import { createScanGateway } from './clamd-gateway.mjs';
// Operator service, not a Vercel function. TLS termination / ACL is mandatory.
const port=Number(process.env.SCE_RECORD_SCANNER_PORT ?? '9084');
if (!Number.isInteger(port)||port<1024||port>65535) throw Error('Invalid scanner port');
const server=createScanGateway({token:process.env.SCE_RECORD_SCANNER_TOKEN,socketPath:process.env.SCE_CLAMD_SOCKET});
server.listen(port,'127.0.0.1');
for(const event of ['SIGTERM','SIGINT'])process.once(event,()=>server.close());
