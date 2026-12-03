import { productionEnv, renderEnv } from './env.js';

export const envProduction = () => renderEnv(productionEnv());

/**
 * The app/index.js `rime build` writes: a Node server that hands each request to adapter-node,
 * with the protocol and host headers set from SITE_URL.
 */
export const nodeServer = `import { createServer } from 'node:http';
import { handler } from './build/handler.js';

const port = process.env.PORT || 3000;
const host = process.env.HOST || '127.0.0.1';
const siteUrl = new URL(process.env.SITE_URL);

createServer((req, res) => {
	// The request's origin, read by adapter-node through PROTOCOL_HEADER and HOST_HEADER
	req.headers['x-rime-protocol'] = siteUrl.protocol.slice(0, -1);
	req.headers['x-rime-host'] = siteUrl.host;
	handler(req, res, () => {
		res.statusCode = 404;
		res.end();
	});
}).listen(port, host, () => {
	console.log(\`server running on http://\${host}:\${port}\`);
});
`;
