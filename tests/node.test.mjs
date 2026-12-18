import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

test('package.json satisfies n8n community node verification metadata', () => {
	const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
	assert.equal(pkg.name, 'n8n-nodes-rhinotenders');
	assert.ok(pkg.keywords.includes('n8n-community-node-package'));
	assert.equal(pkg.dependencies, undefined, 'Verified n8n Cloud nodes should have zero runtime dependencies');
	assert.deepEqual(pkg.n8n.credentials, ['dist/credentials/RhinoTendersApi.credentials.js']);
	assert.deepEqual(pkg.n8n.nodes, ['dist/nodes/RhinoTenders/RhinoTenders.node.js']);
});

test('compiled dist artifacts and SVG icon exist and expose valid node + credential classes', async () => {
	assert.ok(fs.existsSync(path.resolve('dist/nodes/RhinoTenders/rhinotenders.svg')));
	const { RhinoTenders } = await import('../dist/nodes/RhinoTenders/RhinoTenders.node.js');
	const { RhinoTendersApi } = await import('../dist/credentials/RhinoTendersApi.credentials.js');

	const node = new RhinoTenders();
	assert.equal(node.description.name, 'rhinoTenders');
	assert.equal(node.description.usableAsTool, true);
	assert.equal(node.description.credentials[0].name, 'rhinoTendersApi');

	const cred = new RhinoTendersApi();
	assert.equal(cred.name, 'rhinoTendersApi');
	assert.equal(cred.authenticate.type, 'generic');
	assert.equal(cred.test.request.url, '/api/v1/connect/suppliers');
});
