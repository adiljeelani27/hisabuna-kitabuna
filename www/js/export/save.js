// Saves a generated file: on Android straight into the public Downloads folder
// through the small native FileSaver plugin, in a browser through a download
// link. Used by PDF, Excel and backup.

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

export async function saveFile({ fileName, blob }) {
  const cap = window.Capacitor;
  const native = Boolean(cap && cap.isNativePlatform && cap.isNativePlatform());
  const saver = cap && cap.Plugins && cap.Plugins.FileSaver;
  const fs = cap && cap.Plugins && cap.Plugins.Filesystem;
  const share = cap && cap.Plugins && cap.Plugins.Share;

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

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return { where: 'download' };
}
