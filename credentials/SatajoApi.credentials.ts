import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class SatajoApi implements ICredentialType {
	name = 'satajoApi';

	displayName = 'Satajo API';

	icon: Icon = {
		light: 'file:../nodes/Satajo/satajo.svg',
		dark: 'file:../nodes/Satajo/satajo.dark.svg',
	};

	documentationUrl = 'https://github.com/Nicocopopss/n8n-nodes-satajo?tab=readme-ov-file#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'e.g. sat_live_...',
			description:
				'API key of your Satajo company. Create it in Satajo, in Integrations > API keys (admins only).',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://dashboard.satajo.fr',
			required: true,
			description: 'Address of your Satajo dashboard. Keep the default value unless told otherwise.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl.replace(/\\/+$/, "")}}',
			url: '/api/v1/templates',
			method: 'GET',
		},
	};
}
