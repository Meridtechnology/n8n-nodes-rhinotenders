import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

test('package.json satisfies n8n community node verification metadata', () => {
	const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
	assert.equal(pkg.name, 'n8n-nodes-rhinotenders');
	assert.ok(pkg.keywords.includes('n8n-community-node-package'));
	assert.equal(pkg.dependencies, undefined, 'Verified n8n Cloud nodes must have zero runtime dependencies');
	assert.equal(pkg.n8n.strict, true);
	assert.deepEqual(pkg.n8n.credentials, ['dist/credentials/RhinoTendersApi.credentials.js']);
	assert.deepEqual(pkg.n8n.nodes, ['dist/nodes/RhinoTenders/RhinoTenders.node.js']);
});

test('compiled dist artifacts, codex and themed SVG icons exist and expose valid node + credential classes', async () => {
	assert.ok(fs.existsSync(path.resolve('dist/icons/rhinotenders.svg')));
	assert.ok(fs.existsSync(path.resolve('dist/icons/rhinotenders.dark.svg')));
	assert.ok(fs.existsSync(path.resolve('dist/nodes/RhinoTenders/RhinoTenders.node.json')));

	const { RhinoTenders } = await import('../dist/nodes/RhinoTenders/RhinoTenders.node.js');
	const { RhinoTendersApi } = await import('../dist/credentials/RhinoTendersApi.credentials.js');

	const node = new RhinoTenders();
	assert.equal(node.description.name, 'rhinoTenders');
	assert.equal(node.description.usableAsTool, true);
	assert.deepEqual(node.description.icon, {
		light: 'file:../../icons/rhinotenders.svg',
		dark: 'file:../../icons/rhinotenders.dark.svg',
	});
	assert.equal(node.description.credentials[0].name, 'rhinoTendersApi');

	const cred = new RhinoTendersApi();
	assert.equal(cred.name, 'rhinoTendersApi');
	assert.deepEqual(cred.icon, {
		light: 'file:../icons/rhinotenders.svg',
		dark: 'file:../icons/rhinotenders.dark.svg',
	});
	assert.equal(cred.authenticate.type, 'generic');
	assert.equal(cred.test.request.url, '/api/v1/connect/suppliers');
});

function createMockExecContext(params, responsePayload = { success: true, data: {} }) {
	const calls = [];
	const ctx = {
		getInputData: () => [{ json: {} }],
		getCredentials: async () => ({
			apiKey: 'rt_conn_live_test',
			baseUrl: 'https://api.rhinotenders.com/',
		}),
		getNode: () => ({ name: 'RhinoTenders Sourcing', type: 'n8n-nodes-rhinotenders.rhinoTenders' }),
		getNodeParameter: (name, _itemIndex, fallback) =>
			Object.prototype.hasOwnProperty.call(params, name) ? params[name] : fallback,
		continueOnFail: () => false,
		helpers: {
			httpRequestWithAuthentication: async function (credName, options) {
				calls.push({ credName, options });
				return responsePayload;
			},
		},
	};
	return { ctx, calls };
}

test('compliance operation calls /api/v1/connect/suppliers/compliance with lookup params', async () => {
	const { RhinoTenders } = await import('../dist/nodes/RhinoTenders/RhinoTenders.node.js');
	const node = new RhinoTenders();

	const { ctx, calls } = createMockExecContext({
		resource: 'compliance',
		operation: 'list',
		complianceLookupBy: 'external_ref',
		complianceExternalRef: 'ERP-VEND-101',
		complianceOptions: { externalSystem: 'odoo', locale: 'en' },
	});

	const out = await node.execute.call(ctx);
	assert.equal(out[0][0].json.success, true);
	assert.equal(calls.length, 1);
	assert.equal(calls[0].credName, 'rhinoTendersApi');
	assert.equal(calls[0].options.method, 'GET');
	assert.equal(calls[0].options.url, 'https://api.rhinotenders.com/api/v1/connect/suppliers/compliance');
	assert.deepEqual(calls[0].options.qs, {
		external_ref: 'ERP-VEND-101',
		external_system: 'odoo',
		locale: 'en',
	});
});

test('purchaseRequest create requires description >= 5 chars and sends deterministic Idempotency-Key', async () => {
	const { RhinoTenders } = await import('../dist/nodes/RhinoTenders/RhinoTenders.node.js');
	const node = new RhinoTenders();

	// Short description must fail fast before HTTP call
	const bad = createMockExecContext({
		resource: 'purchaseRequest',
		operation: 'create',
		externalRef: 'PR-2026-0042',
		title: 'Valves Q4',
		description: 'abc',
		additionalFields: {},
	});
	await assert.rejects(() => node.execute.call(bad.ctx), /at least 5 characters/);
	assert.equal(bad.calls.length, 0);

	// Valid payload succeeds with Draft-by-Default RFQ auto-convert
	const good = createMockExecContext({
		resource: 'purchaseRequest',
		operation: 'create',
		externalRef: 'PR-2026-0042',
		title: 'Industrial Hydraulic Valves Q4',
		description: 'Replacement hydraulic valves and pressure gauges for Plant A.',
		additionalFields: { currency: 'EUR', autoConvertType: 'rfq' },
	});
	await node.execute.call(good.ctx);
	assert.equal(good.calls.length, 1);
	assert.equal(good.calls[0].options.method, 'POST');
	assert.equal(good.calls[0].options.url, 'https://api.rhinotenders.com/api/v1/connect/purchase-requests');
	assert.equal(good.calls[0].options.headers['Idempotency-Key'], 'pr-PR-2026-0042');
	assert.equal(good.calls[0].options.body.auto_convert_to_consultation_type, 'rfq');
});

test('consultation getAwardPackage enforces numeric consultation ID', async () => {
	const { RhinoTenders } = await import('../dist/nodes/RhinoTenders/RhinoTenders.node.js');
	const node = new RhinoTenders();

	const bad = createMockExecContext({
		resource: 'consultation',
		operation: 'getAwardPackage',
		consultationId: 'not-a-number',
	});
	await assert.rejects(() => node.execute.call(bad.ctx), /positive integer/);

	const good = createMockExecContext({
		resource: 'consultation',
		operation: 'getAwardPackage',
		consultationId: '1550152',
	});
	await node.execute.call(good.ctx);
	assert.equal(
		good.calls[0].options.url,
		'https://api.rhinotenders.com/api/v1/connect/consultations/1550152/award-package',
	);
});
