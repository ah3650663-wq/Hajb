import fs from 'fs';
import path from 'path';
import type { IncomingMessage, ServerResponse } from 'http';
import { handleApiCors } from '../lib/apiCors';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (handleApiCors(req, res)) return;
  const embeddedIpkPath = path.resolve(
    process.cwd(),
    'android-app',
    'app',
    'src',
    'main',
    'assets',
    'yalla_arabi_tv.ipk'
  );

  const ipkExists = fs.existsSync(embeddedIpkPath);
  const ipkSizeBytes = ipkExists ? fs.statSync(embeddedIpkPath).size : 0;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(
    JSON.stringify({
      embeddedIpkAvailable: ipkExists && ipkSizeBytes > 0,
      embeddedIpkSizeBytes: ipkSizeBytes,
    })
  );
}
