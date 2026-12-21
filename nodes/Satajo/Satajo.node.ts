import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodeListSearchResult,
	INodeType,
	INodeTypeDescription,
	JsonObject,
	ResourceMapperFields,
	ResourceMapperValue,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import {
	getTemplates,
	satajoApiRequest,
	simplifyTemplate,
	templateLabel,
	toSingleLine,
	variableLabel,
} from './GenericFunctions';
import { descriptionForStatus } from './errorDescriptions';

const UUID_REGEX = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';

/** Same rule as the Satajo API: "+" then 7 to 15 digits. */
const PHONE_REGEX = /^\+[1-9]\d{6,14}$/;

/** Longest contact name accepted by the Satajo API. */
const CONTACT_NAME_MAX_LENGTH = 100;

/** Longest file name accepted by the Satajo API. */
const FILE_NAME_MAX_LENGTH = 255;

/** Largest file accepted by the Satajo API (images: 5 MB, checked by the API). */
const FILE_MAX_BYTES = 16 * 1024 * 1024;

export class Satajo implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Satajo',
		name: 'satajo',
		icon: { light: 'file:satajo.svg', dark: 'file:satajo.dark.svg' },
		group: ['output'],
		version: [1],
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Send WhatsApp messages through your Satajo dashboard',
		defaults: {
			name: 'Satajo',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'satajoApi',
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
					{ name: 'Message', value: 'message' },
					{ name: 'Template', value: 'template' },
				],
				default: 'message',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['message'] } },
				options: [
					{
						name: 'Send Template',
						value: 'sendTemplate',
						action: 'Send template',
						description: 'Send an approved WhatsApp template',
					},
				],
				default: 'sendTemplate',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['template'] } },
				options: [
					{
						name: 'Get Many',
						value: 'getAll',
						action: 'Get many templates',
						description: 'Get the approved WhatsApp templates of your company',
					},
				],
				default: 'getAll',
			},

			// ----------------------------------
			//         message: sendTemplate
			// ----------------------------------
			{
				displayName: 'Template',
				name: 'templateId',
				type: 'resourceLocator',
				default: { mode: 'list', value: '' },
				required: true,
				description: 'Approved template to send. Only templates the API can send are listed.',
				displayOptions: { show: { resource: ['message'], operation: ['sendTemplate'] } },
				modes: [
					{
						displayName: 'From List',
						name: 'list',
						type: 'list',
						placeholder: 'Select a template...',
						typeOptions: {
							searchListMethod: 'searchTemplates',
							searchable: true,
						},
					},
					{
						displayName: 'By ID',
						name: 'id',
						type: 'string',
						placeholder: 'e.g. 3f2b8c1e-4d5a-4b6c-9e8f-0a1b2c3d4e5f',
						validation: [
							{
								type: 'regex',
								properties: {
									regex: UUID_REGEX,
									errorMessage: 'Enter a valid template ID (from Template > Get Many)',
								},
							},
						],
					},
				],
			},
			{
				displayName: 'Attach File',
				name: 'attachFile',
				type: 'boolean',
				default: false,
				required: true,
				description:
					'Whether to attach the file of the template header. Turn it on when the template list shows that a PDF, an image or a video is required.',
				displayOptions: { show: { resource: ['message'], operation: ['sendTemplate'] } },
			},
			{
				displayName: 'Input Binary Field',
				name: 'binaryPropertyName',
				type: 'string',
				default: 'data',
				required: true,
				placeholder: 'e.g. data',
				hint: 'The name of the input binary field containing the file to be sent',
				description:
					'PDF document (16 MB max), JPEG or PNG image (5 MB max) or MP4 video (16 MB max), depending on the template',
				displayOptions: {
					show: { resource: ['message'], operation: ['sendTemplate'], attachFile: [true] },
				},
			},
			{
				displayName: 'Send To',
				name: 'recipientType',
				type: 'options',
				noDataExpression: true,
				required: true,
				options: [
					{
						name: 'Conversation ID',
						value: 'conversation',
						description:
							'Send to an existing Satajo conversation (also works for a contact without a phone number)',
					},
					{
						name: 'Phone Number',
						value: 'phone',
						description: 'Send to a phone number. A new conversation is created if needed.',
					},
				],
				default: 'phone',
				displayOptions: { show: { resource: ['message'], operation: ['sendTemplate'] } },
			},
			{
				displayName: 'Phone Number',
				name: 'phoneNumber',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'e.g. +33612345678',
				description:
					'Phone number in international format, starting with + and the country code. Spaces, dots and dashes are removed.',
				displayOptions: {
					show: { resource: ['message'], operation: ['sendTemplate'], recipientType: ['phone'] },
				},
			},
			{
				displayName: 'Conversation ID',
				name: 'conversationId',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'e.g. 3f2b8c1e-4d5a-4b6c-9e8f-0a1b2c3d4e5f',
				description: 'ID of the Satajo conversation (returned by a previous send)',
				displayOptions: {
					show: {
						resource: ['message'],
						operation: ['sendTemplate'],
						recipientType: ['conversation'],
					},
				},
			},
			{
				displayName: 'Variables',
				name: 'variables',
				type: 'resourceMapper',
				noDataExpression: true,
				default: {
					mappingMode: 'defineBelow',
					value: null,
				},
				required: true,
				description:
					'Values of the template variables. All of them are required. Each label shows an example value, then the template text around the variable (▢). Line breaks are replaced by spaces.',
				typeOptions: {
					loadOptionsDependsOn: ['templateId.value'],
					resourceMapper: {
						resourceMapperMethod: 'getTemplateVariables',
						mode: 'add',
						addAllFields: true,
						supportAutoMap: false,
						hideNoDataError: true,
						valuesLabel: 'Variables',
						fieldWords: {
							singular: 'variable',
							plural: 'variables',
						},
					},
				},
				displayOptions: { show: { resource: ['message'], operation: ['sendTemplate'] } },
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: { show: { resource: ['message'], operation: ['sendTemplate'] } },
				options: [
					{
						displayName: 'Contact Name',
						name: 'contactName',
						type: 'string',
						default: '',
						description:
							'Name shown in Satajo when the send creates a new conversation. Never sent to the contact. Ignored when the conversation already exists.',
					},
					{
						displayName: 'File Name',
						name: 'fileName',
						type: 'string',
						default: '',
						placeholder: 'e.g. Quote 1234.pdf',
						description:
							'Name of the PDF document shown to the contact. By default, the name of the attached file. Ignored for an image or a video, and when Attach File is off.',
					},
					{
						displayName: 'Idempotency Key',
						name: 'idempotencyKey',
						type: 'string',
						default: '',
						placeholder: 'e.g. order-1234',
						description:
							'Prevents duplicates: a second send with the same key does not send the template again. Use an ID from the source event (order, form answer...), never the current time. 255 characters max.',
					},
				],
			},

			// ----------------------------------
			//         template: getAll
			// ----------------------------------
			{
				displayName: 'Return All',
				name: 'returnAll',
				type: 'boolean',
				default: false,
				description: 'Whether to return all results or only up to a given limit',
				displayOptions: { show: { resource: ['template'], operation: ['getAll'] } },
			},
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				typeOptions: { minValue: 1 },
				default: 50,
				description: 'Max number of results to return',
				displayOptions: {
					show: { resource: ['template'], operation: ['getAll'], returnAll: [false] },
				},
			},
			{
				displayName: 'Simplify',
				name: 'simplify',
				type: 'boolean',
				// Off by default: the output of the workflows made before 0.2.4 does not change.
				default: false,
				description: 'Whether to return a simplified version of the response instead of the raw data',
				displayOptions: { show: { resource: ['template'], operation: ['getAll'] } },
			},
		],
	};

	methods = {
		listSearch: {
			async searchTemplates(
				this: ILoadOptionsFunctions,
				filter?: string,
			): Promise<INodeListSearchResult> {
				const search = (filter ?? '').trim().toLowerCase();
				const templates = await getTemplates.call(this);
				const results = templates
					.filter((t) => t.sendable)
					.filter(
						(t) =>
							search === '' ||
							t.name.toLowerCase().includes(search) ||
							t.body_text.toLowerCase().includes(search),
					)
					.map((t) => ({ name: templateLabel(t), value: t.id }));
				return { results };
			},
		},
		resourceMapping: {
			async getTemplateVariables(this: ILoadOptionsFunctions): Promise<ResourceMapperFields> {
				const templateId = this.getNodeParameter('templateId', undefined, {
					extractValue: true,
				}) as string;
				if (!templateId) return { fields: [] };

				const templates = await getTemplates.call(this);
				const template = templates.find((t) => t.id === templateId);
				if (!template) return { fields: [] };

				const examples = template.variable_examples ?? {};
				return {
					fields: template.variables.map((key) => ({
						id: key,
						displayName: variableLabel(template.body_text, key, examples[key]),
						required: true,
						defaultMatch: false,
						display: true,
						type: 'string',
						canBeUsedToMatch: false,
					})),
					emptyFieldsNotice: 'This template has no variable.',
				};
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;

				if (resource === 'message' && operation === 'sendTemplate') {
					const data = await sendTemplate.call(this, i);
					returnData.push({ json: data, pairedItem: { item: i } });
				} else if (resource === 'template' && operation === 'getAll') {
					const returnAll = this.getNodeParameter('returnAll', i) as boolean;
					let templates = await getTemplates.call(this, i);
					if (!returnAll) {
						const limit = this.getNodeParameter('limit', i) as number;
						templates = templates.slice(0, limit);
					}
					const simplify = this.getNodeParameter('simplify', i, false) as boolean;
					for (const template of templates) {
						returnData.push({
							json: simplify ? simplifyTemplate(template) : template,
							pairedItem: { item: i },
						});
					}
				} else {
					throw new NodeOperationError(
						this.getNode(),
						`The operation "${operation}" is not supported for "${resource}"`,
						{ itemIndex: i },
					);
				}
			} catch (error) {
				if (this.continueOnFail()) {
					const nodeError = error as NodeApiError | NodeOperationError;
					// Only "error" and "message": with any other key, n8n sends the item to the success
					// output instead of the error output.
					returnData.push({
						json: {
							error: nodeError.message,
							message: nodeError.description || nodeError.message,
						},
						pairedItem: { item: i },
					});
					continue;
				}
				// Re-wrapping a NodeApiError or a NodeOperationError hands back the original error.
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex: i });
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}

/** Message > Send Template, for one item. */
async function sendTemplate(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	const templateId = this.getNodeParameter('templateId', i, '', { extractValue: true }) as string;
	if (!templateId) {
		throw new NodeOperationError(this.getNode(), 'The \'Template\' field is empty', {
			itemIndex: i,
			description: 'Choose a template from the list, or give its ID',
		});
	}

	const body: IDataObject = { template_id: templateId };

	const recipientType = this.getNodeParameter('recipientType', i) as string;
	if (recipientType === 'conversation') {
		const conversationId = (this.getNodeParameter('conversationId', i) as string).trim();
		if (!new RegExp(UUID_REGEX).test(conversationId)) {
			throw new NodeOperationError(this.getNode(), 'The \'Conversation ID\' is not valid', {
				itemIndex: i,
				description: 'Expected a Satajo conversation ID, e.g. 3f2b8c1e-4d5a-4b6c-9e8f-0a1b2c3d4e5f',
			});
		}
		body.conversation_id = conversationId;
	} else {
		const phoneNumber = String(this.getNodeParameter('phoneNumber', i)).replace(/[\s.\-()]/g, '');
		if (!PHONE_REGEX.test(phoneNumber)) {
			throw new NodeOperationError(this.getNode(), 'The \'Phone Number\' is not valid', {
				itemIndex: i,
				description:
					'Use the international format: + then the country code and the number, e.g. +33612345678',
			});
		}
		body.to = phoneNumber;
	}

	const mapper = this.getNodeParameter('variables', i, null) as ResourceMapperValue | null;
	const variables: Record<string, string> = {};
	for (const [key, value] of Object.entries(mapper?.value ?? {})) {
		if (value === null || value === undefined) continue;
		// WhatsApp refuses line breaks and tabs in a variable.
		const text = toSingleLine(String(value));
		if (text === '') continue;
		variables[key] = text;
	}
	if (Object.keys(variables).length > 0) body.variables = variables;

	const options = this.getNodeParameter('options', i, {}) as {
		contactName?: string;
		fileName?: string;
		idempotencyKey?: string;
	};
	const contactName = toSingleLine(String(options.contactName ?? ''))
		.slice(0, CONTACT_NAME_MAX_LENGTH)
		.trim();
	if (contactName) body.contact_name = contactName;

	const headers: Record<string, string> = {};
	if (options.idempotencyKey?.trim()) headers['Idempotency-Key'] = options.idempotencyKey.trim();

	const endpoint = '/api/v1/messages/template';
	// Missing in the workflows made before 0.3.0: no file.
	if (this.getNodeParameter('attachFile', i, false) !== true) {
		headers['Content-Type'] = 'application/json';
		return await satajoApiRequest.call(this, 'POST', endpoint, body, headers, i);
	}

	const fileName = toSingleLine(String(options.fileName ?? ''))
		.slice(0, FILE_NAME_MAX_LENGTH)
		.trim();
	if (fileName) body.file_name = fileName;

	// No Content-Type here: it is set with the boundary of the form.
	const form = await buildFileForm.call(this, body, i);
	return await satajoApiRequest.call(this, 'POST', endpoint, form, headers, i);
}

/** Form expected by the Satajo API: `payload` (the usual JSON, as text) and `file`. */
async function buildFileForm(
	this: IExecuteFunctions,
	payload: IDataObject,
	i: number,
): Promise<FormData> {
	const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;
	const binaryData = this.helpers.assertBinaryData(i, binaryPropertyName);
	const file = await this.helpers.getBinaryDataBuffer(i, binaryPropertyName);

	if (file.length === 0) {
		throw new NodeOperationError(this.getNode(), 'The file to attach is empty', {
			itemIndex: i,
			description: `Check the binary field '${binaryPropertyName}' of the previous node`,
		});
	}
	if (file.length > FILE_MAX_BYTES) {
		throw new NodeOperationError(this.getNode(), 'The file is too large', {
			itemIndex: i,
			description: descriptionForStatus(413),
		});
	}

	const form = new FormData();
	form.append('payload', JSON.stringify(payload));
	form.append(
		'file',
		new Blob([file], { type: binaryData.mimeType }),
		binaryData.fileName || 'Document',
	);
	return form;
}
