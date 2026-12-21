import fs from 'fs';
import path from 'path';
import type { IncomingMessage, ServerResponse } from 'http';
import { handleApiCors } from '../lib/apiCors';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (handleApiCors(req, res)) return;
  const apkFilePath = path.resolve(process.cwd(), 'public', 'downloads', 'yalla-arabi.apk');
  const embeddedIpkPath = path.resolve(
    process.cwd(),
    'android-app',
    'app',
    'src',
    'main',
    'assets',
    'yalla_arabi_tv.ipk'
  );

  const apkExists = fs.existsSync(apkFilePath);
  const apkSizeBytes = apkExists ? fs.statSync(apkFilePath).size : 0;
  const ipkExists = fs.existsSync(embeddedIpkPath);
  const ipkSizeBytes = ipkExists ? fs.statSync(embeddedIpkPath).size : 0;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(
    JSON.stringify({
      available: apkExists && apkSizeBytes > 0,
      fileName: 'yalla-arabi.apk',
      downloadUrl: '/downloads/yalla-arabi.apk',
      sizeBytes: apkSizeBytes,
      embeddedIpkAvailable: ipkExists && ipkSizeBytes > 0,
      embeddedIpkSizeBytes: ipkSizeBytes,
    })
  );
}
