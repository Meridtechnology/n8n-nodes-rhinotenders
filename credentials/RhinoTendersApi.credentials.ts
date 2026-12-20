import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class RhinoTendersApi implements ICredentialType {
	name = 'rhinoTendersApi';

	displayName = 'RhinoTenders Connect API';

	icon: Icon = {
		light: 'file:../icons/rhinotenders.svg',
		dark: 'file:../icons/rhinotenders.dark.svg',
	};

	documentationUrl = 'https://sourcing.rhinotenders.com/integration';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'rt_conn_live_...',
			description:
				'Scoped Connect ERP API key generated in RhinoTenders Sourcing > Integrations',
		},
		{
			displayName: 'API Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://api.rhinotenders.com',
			required: true,
			description:
				'Base URL of your RhinoTenders API environment (default: https://api.rhinotenders.com)',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
				Accept: 'application/json',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl.replace(/\\/+$/, "")}}',
			url: '/api/v1/connect/suppliers',
			method: 'GET',
			qs: { per_page: 1 },
		},
	};
}
