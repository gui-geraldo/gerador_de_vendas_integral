// Teste rapido: gera um QR em PNG e le de volta (sharp + zxing-wasm).
import QRCode from 'qrcode';
import { lerQrDaImagem } from '../src/qr.ts';

const texto = 'https://exemplo.invalid/nfce/qrcode?p=35261212345678000195650010000012341000012341|2|1|1|DEMO';
const png = await QRCode.toBuffer(texto, { width: 600, margin: 4 });
const lido = await lerQrDaImagem(png);
console.log(lido === texto ? 'OK: QR lido igual' : `FALHOU: ${lido}`);
