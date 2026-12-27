package com.aadi.cashbook;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

// Writes an exported PDF/Excel/backup straight into the phone's public
// Downloads folder, or into Documents/<folder> for "Save to Files", without
// opening the share sheet. Android 10+ goes through MediaStore (no storage
// permission needed); older versions write the file directly after asking for
// WRITE_EXTERNAL_STORAGE.
@CapacitorPlugin(
        name = "FileSaver",
        permissions = {
                @Permission(alias = "storage", strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE })
        })
public class FileSaverPlugin extends Plugin {

    @PluginMethod
    public void saveToDownloads(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                && getPermissionState("storage") != PermissionState.GRANTED) {
            requestPermissionForAlias("storage", call, "storageCallback");
            return;
        }
        writeFile(call);
    }

    @PermissionCallback
    private void storageCallback(PluginCall call) {
        if (getPermissionState("storage") == PermissionState.GRANTED) writeFile(call);
        else call.reject("Storage permission is needed to save to Downloads");
    }

    @PluginMethod
    public void saveToFolder(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                && getPermissionState("storage") != PermissionState.GRANTED) {
            requestPermissionForAlias("storage", call, "folderStorageCallback");
            return;
        }
        writeFolderFile(call);
    }

    @PermissionCallback
    private void folderStorageCallback(PluginCall call) {
        if (getPermissionState("storage") == PermissionState.GRANTED) writeFolderFile(call);
        else call.reject("Storage permission is needed to save to Documents");
    }

    private void writeFile(PluginCall call) {
        String fileName = call.getString("fileName");
        String base64 = call.getString("base64");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        if (fileName == null || fileName.isEmpty() || base64 == null) {
            call.reject("Missing file name or data");
            return;
        }

        Uri uri = null;
        try {
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            ContentResolver resolver = getContext().getContentResolver();

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
                values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.Downloads.IS_PENDING, 1);
                uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new Exception("Could not create the file");

                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) throw new Exception("Could not open the file");
                    out.write(bytes);
                }

                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("Could not open Downloads");
                File file = uniqueFile(dir, fileName);
                try (FileOutputStream out = new FileOutputStream(file)) {
                    out.write(bytes);
                }
                uri = Uri.fromFile(file);
            }

            JSObject result = new JSObject();
            result.put("uri", uri.toString());
            result.put("fileName", displayName(resolver, uri, fileName));
            call.resolve(result);
        } catch (Exception e) {
            if (uri != null) {
                try { getContext().getContentResolver().delete(uri, null, null); } catch (Exception ignored) { }
            }
            call.reject("Could not save to Downloads: " + e.getMessage(), e);
        }
    }

    private void writeFolderFile(PluginCall call) {
        String fileName = call.getString("fileName");
        String base64 = call.getString("base64");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String folder = sanitizeFolder(call.getString("folder"));
        boolean overwrite = Boolean.TRUE.equals(call.getBoolean("overwrite", false));
        if (fileName == null || fileName.isEmpty() || base64 == null) {
            call.reject("Missing file name or data");
            return;
        }

        Uri uri = null;
        boolean deleteOnError = false;
        try {
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            ContentResolver resolver = getContext().getContentResolver();
            String savedName = fileName;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                Uri collection = MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
                String relativePath = Environment.DIRECTORY_DOCUMENTS + "/" + folder;
                if (overwrite) {
                    uri = findFolderFile(resolver, collection, fileName, relativePath);
                }
                if (uri != null) {
                    // Reuse the existing MediaStore row so a regenerated report
                    // replaces the exact file instead of adding "name (1).pdf".
                    try (OutputStream out = resolver.openOutputStream(uri, "wt")) {
                        if (out == null) throw new Exception("Could not open the file");
                        out.write(bytes);
                    }
                    ContentValues update = new ContentValues();
                    update.put(MediaStore.Files.FileColumns.MIME_TYPE, mimeType);
                    update.put(MediaStore.Files.FileColumns.IS_PENDING, 0);
                    resolver.update(uri, update, null, null);
                    savedName = displayName(resolver, uri, fileName);
                } else {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Files.FileColumns.DISPLAY_NAME, fileName);
                    values.put(MediaStore.Files.FileColumns.MIME_TYPE, mimeType);
                    values.put(MediaStore.Files.FileColumns.RELATIVE_PATH, relativePath);
                    values.put(MediaStore.Files.FileColumns.IS_PENDING, 1);
                    uri = resolver.insert(collection, values);
                    if (uri == null) throw new Exception("Could not create the file");
                    deleteOnError = true;

                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) throw new Exception("Could not open the file");
                        out.write(bytes);
                    }

                    values.clear();
                    values.put(MediaStore.Files.FileColumns.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                    savedName = displayName(resolver, uri, fileName);
                }
            } else {
                File dir = new File(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), folder);
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("Could not open Documents");
                File file = overwrite ? new File(dir, fileName) : uniqueFile(dir, fileName);
                deleteOnError = !file.exists();
                try (FileOutputStream out = new FileOutputStream(file)) {
                    out.write(bytes);
                }
                savedName = file.getName();
                uri = Uri.fromFile(file);
            }

            JSObject result = new JSObject();
            result.put("uri", uri.toString());
            result.put("fileName", savedName);
            result.put("folder", folder);
            call.resolve(result);
        } catch (Exception e) {
            if (uri != null && deleteOnError) {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        getContext().getContentResolver().delete(uri, null, null);
                    } else {
                        File failed = new File(uri.getPath());
                        if (failed.exists()) failed.delete();
                    }
                } catch (Exception ignored) { }
            }
            call.reject("Could not save to " + folder + ": " + e.getMessage(), e);
        }
    }

    // Finds an existing file with this exact name inside Documents/<folder>.
    // MediaStore keeps RELATIVE_PATH with a trailing slash on most devices, so
    // match both forms to be safe.
    private Uri findFolderFile(ContentResolver resolver, Uri collection, String fileName, String relativePath) {
        String selection = MediaStore.Files.FileColumns.DISPLAY_NAME + "=? AND ("
                + MediaStore.Files.FileColumns.RELATIVE_PATH + "=? OR "
                + MediaStore.Files.FileColumns.RELATIVE_PATH + "=?)";
        String[] args = new String[] { fileName, relativePath + "/", relativePath };
        try (Cursor cursor = resolver.query(collection,
                new String[] { MediaStore.Files.FileColumns._ID }, selection, args, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                long id = cursor.getLong(0);
                return ContentUris.withAppendedId(collection, id);
            }
        } catch (Exception ignored) { }
        return null;
    }

    private String sanitizeFolder(String folder) {
        String fallback = "Hisabuna Kitabuna";
        if (folder == null) return fallback;
        String clean = folder.trim().replace('/', '_').replace('\\', '_');
        if (clean.isEmpty() || clean.equals(".") || clean.equals("..")) return fallback;
        return clean;
    }

    // MediaStore renames a duplicate to "name (1).ext"; return what it actually
    // wrote so the toast can show the right name.
    private String displayName(ContentResolver resolver, Uri uri, String fallback) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return fallback;
        try (Cursor cursor = resolver.query(uri, new String[] { MediaStore.Downloads.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                String name = cursor.getString(0);
                if (name != null && !name.isEmpty()) return name;
            }
        } catch (Exception ignored) { }
        return fallback;
    }

    private File uniqueFile(File dir, String fileName) {
        File file = new File(dir, fileName);
        if (!file.exists()) return file;
        int dot = fileName.lastIndexOf('.');
        String base = dot > 0 ? fileName.substring(0, dot) : fileName;
        String ext = dot > 0 ? fileName.substring(dot) : "";
        for (int i = 1; i < 1000; i++) {
            file = new File(dir, base + " (" + i + ")" + ext);
            if (!file.exists()) return file;
        }
        return new File(dir, base + "-" + System.currentTimeMillis() + ext);
    }
}
