import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Printer } from '@capgo/capacitor-printer';

// Closing the share sheet or the print dialog without choosing anything is not a failure
export function isCancel(err: unknown) {
  const message = String((err as { message?: string })?.message ?? err);
  return /cancel/i.test(message);
}

// In the Android app the page has no downloads folder to save into, so the file is
// written to the app's cache and handed to the phone's share sheet (Files, Drive,
// WhatsApp, Excel...). In a browser it downloads as usual.
export async function saveTextFile(name: string, text: string, mime: string) {
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({
      path: name,
      data: text,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({ title: name, files: [uri] });
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// window.print() does nothing inside the Android app; there the page goes to Android's
// own print screen, which can also save it as a PDF. The page's print styles apply.
export async function printPage(name: string) {
  if (Capacitor.isNativePlatform()) {
    await Printer.printWebView({ name });
    return;
  }
  window.print();
}
