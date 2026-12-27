// Saves a generated file: on Android straight into the public Downloads folder
// through the small native FileSaver plugin, in a browser through a download
// link. Used by PDF, Excel and backup. Report exports can also go into the
// public Documents/Hisabuna Kitabuna folder or out through the share sheet.

export const EXPORT_FOLDER = 'Hisabuna Kitabuna';

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function downloadBlob({ fileName, blob }) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function nativePlugins() {
  const cap = window.Capacitor;
  const native = Boolean(cap && cap.isNativePlatform && cap.isNativePlatform());
  const plugins = (cap && cap.Plugins) || {};
  return { native, saver: plugins.FileSaver, fs: plugins.Filesystem, share: plugins.Share };
}

export async function saveFile({ fileName, blob }) {
  const { native, saver, fs, share } = nativePlugins();

  if (native && saver) {
    const base64 = await blobToBase64(blob);
    const saved = await saver.saveToDownloads({
      fileName,
      base64,
      mimeType: blob.type || 'application/octet-stream',
    });
    return {
      where: 'downloads',
      uri: saved.uri,
      fileName: saved.fileName || fileName,
    };
  }

  // Older native builds without FileSaver: keep the share sheet working.
  if (native && fs && share) {
    const base64 = await blobToBase64(blob);
    const saved = await fs.writeFile({ path: fileName, data: base64, directory: 'CACHE' });
    await share.share({ title: fileName, url: saved.uri });
    return { where: 'shared', uri: saved.uri };
  }

  downloadBlob({ fileName, blob });
  return { where: 'download' };
}

// Saves into Documents/<folder> on Android; falls back to a normal browser
// download on the web.
export async function saveToFiles({ fileName, blob, folder = EXPORT_FOLDER, overwrite = false }) {
  const { native, saver } = nativePlugins();

  if (native && saver && saver.saveToFolder) {
    const base64 = await blobToBase64(blob);
    const saved = await saver.saveToFolder({
      fileName,
      base64,
      mimeType: blob.type || 'application/octet-stream',
      folder,
      overwrite,
    });
    return {
      where: 'files',
      uri: saved.uri,
      fileName: saved.fileName || fileName,
      folder: saved.folder || folder,
    };
  }

  downloadBlob({ fileName, blob });
  return { where: 'download' };
}

// Opens the Android share sheet with the generated file.
export async function shareFile({ fileName, blob }) {
  const { native, fs, share } = nativePlugins();

  if (native && fs && share) {
    const base64 = await blobToBase64(blob);
    const saved = await fs.writeFile({ path: fileName, data: base64, directory: 'CACHE' });
    await share.share({ title: fileName, url: saved.uri });
    return { where: 'shared', uri: saved.uri };
  }

  if (!native && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const type = blob.type || 'application/octet-stream';
    const file = new File([blob], fileName, { type });
    if (!navigator.canShare || navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: fileName });
        return { where: 'shared' };
      } catch (err) {
        if (err && err.name === 'AbortError') return { where: 'cancelled' };
        throw err;
      }
    }
  }

  throw new Error('Sharing works in the Android app only');
}
