import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	INode,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

const ALLOWED_CONSULTATION_TYPES = ['rfq', 'rfp', 'rfi', ''] as const;

function sanitizeBaseUrl(raw: string, node: INode): string {
	const cleaned = raw.trim().replace(/\/+$/, '');
	let parsed: URL;
	try {
		parsed = new URL(cleaned);
	} catch {
		throw new NodeOperationError(node, 'Invalid RhinoTenders API Base URL.');
	}
	if (parsed.protocol !== 'https:') {
		throw new NodeOperationError(node, 'RhinoTenders API Base URL must use https://.');
	}
	return cleaned;
}

function sanitizeIdempotencyKey(raw: string): string {
	return raw
		.trim()
		.replace(/[^A-Za-z0-9._:@-]/g, '-')
		.slice(0, 120);
}

export class RhinoTenders implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'RhinoTenders Sourcing',
		name: 'rhinoTenders',
		icon: {
			light: 'file:../../icons/rhinotenders.svg',
			dark: 'file:../../icons/rhinotenders.dark.svg',
		},
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["resource"] + ": " + $parameter["operation"]}}',
		description:
			'Integrate ERP purchase requisitions, supplier panels, KYB checks, and sourcing RFQs with RhinoTenders Connect API',
		defaults: {
			name: 'RhinoTenders Sourcing',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'rhinoTendersApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Compliance (KYB)', value: 'compliance' },
					{ name: 'Consultation', value: 'consultation' },
					{ name: 'Purchase Request', value: 'purchaseRequest' },
					{ name: 'Supplier', value: 'supplier' },
				],
				default: 'purchaseRequest',
			},
			// Purchase Request operations
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['purchaseRequest'] } },
				options: [
					{
						name: 'Create',
						value: 'create',
						description:
							'Create an ERP purchase request and optionally convert it into a draft RFQ/RFP/RFI',
						action: 'Create a purchase request',
					},
					{
						name: 'List',
						value: 'list',
						description: 'List synced purchase requests',
						action: 'List purchase requests',
					},
				],
				default: 'create',
			},
			// Supplier operations
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['supplier'] } },
				options: [
					{
						name: 'Batch Upsert',
						value: 'batchUpsert',
						description: 'Synchronize ERP vendors into RhinoTenders in batch',
						action: 'Batch upsert suppliers',
					},
					{
						name: 'List',
						value: 'list',
						description: 'List or search suppliers in your buyer panel',
						action: 'List suppliers',
					},
				],
				default: 'list',
			},
			// Consultation operations
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['consultation'] } },
				options: [
					{
						name: 'Get Award Package',
						value: 'getAwardPackage',
						description:
							'Retrieve the structured award package to generate an ERP Purchase Order',
						action: 'Get consultation award package',
					},
					{
						name: 'List',
						value: 'list',
						description: 'List sourcing consultations (RFQ/RFP/RFI)',
						action: 'List consultations',
					},
				],
				default: 'list',
			},
			// Compliance operations
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['compliance'] } },
				options: [
					{
						name: 'Get Supplier Status',
						value: 'list',
						description: 'Fetch KYB and compliance readiness details for a supplier',
						action: 'Get supplier compliance status',
					},
				],
				default: 'list',
			},
			// Purchase Request -> Create required fields
			{
				displayName: 'External Reference',
				name: 'externalRef',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'PR-2026-0042',
				description: 'Unique ERP purchase requisition reference (also used for idempotency)',
				displayOptions: { show: { resource: ['purchaseRequest'], operation: ['create'] } },
			},
			{
				displayName: 'Title',
				name: 'title',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'Industrial maintenance spare parts Q4',
				displayOptions: { show: { resource: ['purchaseRequest'], operation: ['create'] } },
			},
			{
				displayName: 'Description',
				name: 'description',
				type: 'string',
				typeOptions: { rows: 3 },
				required: true,
				default: '',
				placeholder: 'Technical specification, quantities, and target delivery window',
				description: 'Detailed scope of the purchase requisition (minimum 5 characters)',
				displayOptions: { show: { resource: ['purchaseRequest'], operation: ['create'] } },
			},
			// Purchase Request -> Create additional fields
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['purchaseRequest'], operation: ['create'] } },
				options: [
					{
						displayName: 'Auto-Convert to Draft Consultation',
						name: 'autoConvertType',
						type: 'options',
						options: [
							{ name: 'Do Not Convert (Store Requisition Only)', value: '' },
							{ name: 'RFI Draft', value: 'rfi' },
							{ name: 'RFP Draft', value: 'rfp' },
							{ name: 'RFQ Draft', value: 'rfq' },
						],
						default: 'rfq',
					},
					{
						displayName: 'Currency',
						name: 'currency',
						type: 'string',
						default: 'EUR',
						placeholder: 'EUR, USD, DZD...',
					},
					{
						displayName: 'Idempotency Key',
						name: 'idempotencyKey',
						type: 'string',
						default: '',
						description:
							'Optional custom Idempotency-Key header (defaults to pr- followed by the External Reference)',
					},
				],
			},
			// Supplier -> Batch Upsert required fields
			{
				displayName: 'External System',
				name: 'externalSystem',
				type: 'options',
				required: true,
				options: [
					{ name: 'Generic ERP', value: 'generic' },
					{ name: 'Ivalua', value: 'ivalua' },
					{ name: 'Odoo', value: 'odoo' },
					{ name: 'Oracle EBS', value: 'oracle_ebs' },
					{ name: 'Oracle Fusion', value: 'oracle_fusion' },
					{ name: 'SAP S/4HANA', value: 'sap_s4' },
				],
				default: 'odoo',
				displayOptions: { show: { resource: ['supplier'], operation: ['batchUpsert'] } },
			},
			{
				displayName: 'Suppliers JSON Array',
				name: 'suppliersJson',
				type: 'json',
				required: true,
				default:
					'[{"external_ref":"VEND-001","company_name":"ACME Industrial Supply","status":"approved"}]',
				description:
					'Array of supplier objects matching RhinoTenders Connect /suppliers/batch schema',
				displayOptions: { show: { resource: ['supplier'], operation: ['batchUpsert'] } },
			},
			// Supplier -> Batch Upsert additional fields
			{
				displayName: 'Additional Fields',
				name: 'supplierAdditionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['supplier'], operation: ['batchUpsert'] } },
				options: [
					{
						displayName: 'Idempotency Key',
						name: 'supplierIdempotencyKey',
						type: 'string',
						default: '',
						description: 'Optional custom Idempotency-Key header for safe ERP retries',
					},
				],
			},
			// Consultation -> Award Package required field
			{
				displayName: 'Consultation ID',
				name: 'consultationId',
				type: 'string',
				required: true,
				default: '',
				placeholder: '12345',
				displayOptions: { show: { resource: ['consultation'], operation: ['getAwardPackage'] } },
			},
			// Compliance -> Get Supplier Status lookup fields
			{
				displayName: 'Lookup By',
				name: 'complianceLookupBy',
				type: 'options',
				required: true,
				options: [
					{ name: 'External Reference', value: 'external_ref' },
					{ name: 'Supplier ID', value: 'supplier_id' },
				],
				default: 'external_ref',
				displayOptions: { show: { resource: ['compliance'], operation: ['list'] } },
			},
			{
				displayName: 'External Reference',
				name: 'complianceExternalRef',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'ERP-VEND-101',
				description: 'ERP supplier reference to check KYB compliance for',
				displayOptions: {
					show: {
						resource: ['compliance'],
						operation: ['list'],
						complianceLookupBy: ['external_ref'],
					},
				},
			},
			{
				displayName: 'Supplier ID',
				name: 'complianceSupplierId',
				type: 'string',
				required: true,
				default: '',
				placeholder: '42',
				description: 'Numeric RhinoTenders buyer-panel supplier ID',
				displayOptions: {
					show: {
						resource: ['compliance'],
						operation: ['list'],
						complianceLookupBy: ['supplier_id'],
					},
				},
			},
			{
				displayName: 'Options',
				name: 'complianceOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: { show: { resource: ['compliance'], operation: ['list'] } },
				options: [
					{
						displayName: 'External System',
						name: 'externalSystem',
						type: 'string',
						default: '',
						placeholder: 'odoo, sap_s4, oracle_fusion...',
					},
					{
						displayName: 'Locale',
						name: 'locale',
						type: 'options',
						options: [
							{ name: 'Arabic', value: 'ar' },
							{ name: 'English', value: 'en' },
							{ name: 'French', value: 'fr' },
						],
						default: 'en',
					},
				],
			},
			// List filters (Supplier & Consultation)
			{
				displayName: 'Filters',
				name: 'listFilters',
				type: 'collection',
				placeholder: 'Add Filter',
				default: {},
				displayOptions: {
					show: {
						resource: ['supplier', 'consultation'],
						operation: ['list'],
					},
				},
				options: [
					{
						displayName: 'External Reference',
						name: 'externalRef',
						type: 'string',
						default: '',
						placeholder: 'ERP-VEND-101',
					},
					{
						displayName: 'Per Page',
						name: 'perPage',
						type: 'number',
						typeOptions: { minValue: 1, maxValue: 100 },
						default: 20,
					},
				],
			},
			// List pagination (Purchase Request)
			{
				displayName: 'Options',
				name: 'paginationOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: {
					show: {
						resource: ['purchaseRequest'],
						operation: ['list'],
					},
				},
				options: [
					{
						displayName: 'Per Page',
						name: 'perPage',
						type: 'number',
						typeOptions: { minValue: 1, maxValue: 100 },
						default: 20,
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const credentials = await this.getCredentials('rhinoTendersApi');
		const baseUrl = sanitizeBaseUrl(
			String(credentials.baseUrl || 'https://api.rhinotenders.com'),
			this.getNode(),
		);

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;

				let method: IHttpRequestMethods = 'GET';
				let path = '';
				const qs: IDataObject = {};
				const headers: IDataObject = {};
				let body: IDataObject | undefined;

				if (resource === 'purchaseRequest' && operation === 'create') {
					const externalRef = (this.getNodeParameter('externalRef', i) as string).trim();
					const title = (this.getNodeParameter('title', i) as string).trim();
					const additionalFields = this.getNodeParameter('additionalFields', i, {}) as IDataObject;
					const topDescription = String(this.getNodeParameter('description', i, '') ?? '').trim();
					const description = topDescription || String(additionalFields.description ?? '').trim();
					const currency = (String(additionalFields.currency ?? 'EUR').trim() || 'EUR').toUpperCase();
					const autoConvertType =
						additionalFields.autoConvertType !== undefined
							? String(additionalFields.autoConvertType)
							: 'rfq';
					const customIdem = String(additionalFields.idempotencyKey ?? '').trim();

					if (!externalRef || !title) {
						throw new NodeOperationError(
							this.getNode(),
							'External Reference and Title are required.',
							{ itemIndex: i },
						);
					}
					if (description.length < 5) {
						throw new NodeOperationError(
							this.getNode(),
							'Description is required and must be at least 5 characters.',
							{ itemIndex: i },
						);
					}
					if (
						!ALLOWED_CONSULTATION_TYPES.includes(
							autoConvertType as (typeof ALLOWED_CONSULTATION_TYPES)[number],
						)
					) {
						throw new NodeOperationError(this.getNode(), 'Invalid consultation type.', {
							itemIndex: i,
						});
					}

					method = 'POST';
					path = '/api/v1/connect/purchase-requests';
					headers['Idempotency-Key'] = sanitizeIdempotencyKey(customIdem || `pr-${externalRef}`);
					body = {
						external_ref: externalRef,
						title,
						description,
						currency,
					};
					if (autoConvertType) {
						body.auto_convert_to_consultation_type = autoConvertType;
					}
				} else if (resource === 'purchaseRequest' && operation === 'list') {
					const options = this.getNodeParameter('paginationOptions', i, {}) as IDataObject;
					method = 'GET';
					path = '/api/v1/connect/purchase-requests';
					qs.per_page = Number(options.perPage ?? 20);
				} else if (resource === 'supplier' && operation === 'list') {
					const filters = this.getNodeParameter('listFilters', i, {}) as IDataObject;
					method = 'GET';
					path = '/api/v1/connect/suppliers';
					qs.per_page = Number(filters.perPage ?? 20);
					const extRef = String(filters.externalRef ?? '').trim();
					if (extRef) qs.external_ref = extRef;
				} else if (resource === 'supplier' && operation === 'batchUpsert') {
					const externalSystem = this.getNodeParameter('externalSystem', i) as string;
					const rawJson = this.getNodeParameter('suppliersJson', i);
					const suppliers = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
					if (!Array.isArray(suppliers) || suppliers.length === 0) {
						throw new NodeOperationError(
							this.getNode(),
							'Suppliers JSON Array must be a non-empty array.',
							{ itemIndex: i },
						);
					}
					const additional = this.getNodeParameter(
						'supplierAdditionalFields',
						i,
						{},
					) as IDataObject;
					const customIdem = String(additional.supplierIdempotencyKey ?? '').trim();
					method = 'POST';
					path = '/api/v1/connect/suppliers/batch';
					headers['Idempotency-Key'] = sanitizeIdempotencyKey(
						customIdem || `sup-${Date.now()}-${i}`,
					);
					body = {
						external_system: externalSystem,
						continue_on_error: true,
						suppliers,
					};
				} else if (resource === 'consultation' && operation === 'list') {
					const filters = this.getNodeParameter('listFilters', i, {}) as IDataObject;
					method = 'GET';
					path = '/api/v1/connect/consultations';
					qs.per_page = Number(filters.perPage ?? 20);
					const extRef = String(filters.externalRef ?? '').trim();
					if (extRef) qs.external_ref = extRef;
				} else if (resource === 'consultation' && operation === 'getAwardPackage') {
					const consultationId = (this.getNodeParameter('consultationId', i) as string).trim();
					if (!/^\d{1,18}$/.test(consultationId)) {
						throw new NodeOperationError(
							this.getNode(),
							'Consultation ID must be a positive integer.',
							{ itemIndex: i },
						);
					}
					method = 'GET';
					path = `/api/v1/connect/consultations/${encodeURIComponent(consultationId)}/award-package`;
				} else if (resource === 'compliance' && operation === 'list') {
					const lookupBy = String(this.getNodeParameter('complianceLookupBy', i, 'external_ref'));
					const options = this.getNodeParameter('complianceOptions', i, {}) as IDataObject;
					method = 'GET';
					path = '/api/v1/connect/suppliers/compliance';
					if (lookupBy === 'supplier_id') {
						const supplierId = String(
							this.getNodeParameter('complianceSupplierId', i, '') ?? '',
						).trim();
						if (!/^\d{1,18}$/.test(supplierId)) {
							throw new NodeOperationError(
								this.getNode(),
								'Supplier ID must be a positive integer.',
								{ itemIndex: i },
							);
						}
						qs.supplier_id = Number(supplierId);
					} else {
						const extRef = String(
							this.getNodeParameter('complianceExternalRef', i, '') ?? '',
						).trim();
						if (!extRef) {
							throw new NodeOperationError(
								this.getNode(),
								'External Reference is required for supplier compliance lookup.',
								{ itemIndex: i },
							);
						}
						qs.external_ref = extRef;
					}
					const externalSystem = String(options.externalSystem ?? '').trim();
					if (externalSystem) qs.external_system = externalSystem;
					const locale = String(options.locale ?? '').trim();
					if (locale) qs.locale = locale;
				} else {
					throw new NodeOperationError(
						this.getNode(),
						`Unsupported resource/operation: ${resource}/${operation}`,
						{ itemIndex: i },
					);
				}

				const response = await this.helpers.httpRequestWithAuthentication.call(
					this,
					'rhinoTendersApi',
					{
						method,
						url: `${baseUrl}${path}`,
						qs,
						headers,
						body,
						json: true,
					},
				);

				returnData.push({
					json: (typeof response === 'object' && response !== null
						? response
						: { result: response }) as IDataObject,
					pairedItem: { item: i },
				});
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: error instanceof Error ? error.message : String(error) },
						pairedItem: { item: i },
					});
					continue;
				}
				if (error instanceof NodeOperationError) {
					throw new NodeOperationError(this.getNode(), error.message, { itemIndex: i });
				}
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
			}
		}

		return [returnData];
	}
}
