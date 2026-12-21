import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

import { descriptionForStatus } from './errorDescriptions';

/** Satajo waits up to 30 s for WhatsApp: a little more here. */
const REQUEST_TIMEOUT_MS = 35000;

/** A template as returned by GET /api/v1/templates. */
export interface SatajoTemplate extends IDataObject {
	id: string;
	name: string;
	language: string;
	category: string | null;
	header_text: string | null;
	body_text: string;
	footer_text: string | null;
	variables: string[];
	variable_examples?: Record<string, string>;
	sendable: boolean;
	unsupported_reason: string | null;
}

interface SatajoErrorBody {
	success?: boolean;
	error?: { code?: string; message?: string; details?: IDataObject };
}

/** English message for each HTTP status returned by the Satajo API. */
function messageForStatus(status: number, details: IDataObject | undefined): string {
	switch (status) {
		case 400:
			return 'Satajo refused the request: some data is missing or invalid';
		case 401:
			return 'The Satajo API key is missing, invalid or revoked';
		case 403:
			return 'This Satajo account cannot use the API (the subscription must be active)';
		case 404:
			return 'Template or conversation not found in this Satajo account';
		case 409:
			return 'Satajo could not process the request (conflict)';
		case 422:
			return 'The template could not be sent (refused by WhatsApp or not supported by the API)';
		case 429: {
			const retryAfter = details?.retry_after;
			return retryAfter !== undefined
				? `Too many requests to Satajo: retry in ${String(retryAfter)} seconds`
				: 'Too many requests to Satajo: retry later';
		}
		case 502:
			return 'The Satajo sending service is unreachable';
		case 504:
			return 'The Satajo sending service did not answer in time: the template may have been sent';
		default:
			return `Satajo returned an unexpected response (HTTP ${status})`;
	}
}

/**
 * Calls the Satajo public API with the "Satajo API" credential.
 * Returns the `data` of the response, or throws a NodeApiError: what happened (message) and what
 * to do (description), both in English. The messages of the API, in French, are never shown.
 * No automatic retry: a refused send retried would create several failed messages.
 */
export async function satajoApiRequest(
	this: IExecuteFunctions | ILoadOptionsFunctions,
	method: IHttpRequestMethods,
	endpoint: string,
	body?: IDataObject,
	headers?: Record<string, string>,
	itemIndex?: number,
): Promise<IDataObject> {
	const credentials = await this.getCredentials('satajoApi');
	const baseUrl = String(credentials.baseUrl ?? '').replace(/\/+$/, '');

	const options: IHttpRequestOptions = {
		method,
		url: `${baseUrl}${endpoint}`,
		headers: { Accept: 'application/json', ...(headers ?? {}) },
		json: true,
		timeout: REQUEST_TIMEOUT_MS,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	};
	if (body !== undefined) options.body = body;

	const response = (await this.helpers.httpRequestWithAuthentication.call(
		this,
		'satajoApi',
		options,
	)) as { statusCode: number; body: unknown };

	const status = response.statusCode;
	const responseBody = (response.body ?? {}) as IDataObject & SatajoErrorBody;

	if (status >= 200 && status < 300 && responseBody.success !== false) {
		return (responseBody.data as IDataObject | undefined) ?? {};
	}

	const code = responseBody.error?.code ?? null;
	const details = responseBody.error?.details;

	throw new NodeApiError(this.getNode(), { status, code } as JsonObject, {
		message: messageForStatus(status, details),
		description: descriptionForStatus(status, details),
		httpCode: String(status),
		itemIndex,
	});
}

/** Approved templates of the company. */
export async function getTemplates(
	this: IExecuteFunctions | ILoadOptionsFunctions,
	itemIndex?: number,
): Promise<SatajoTemplate[]> {
	const data = await satajoApiRequest.call(this, 'GET', '/api/v1/templates', undefined, undefined, itemIndex);
	return Array.isArray(data.templates) ? (data.templates as SatajoTemplate[]) : [];
}

/** Get Many with Simplify: the fields needed to choose and send a template. */
export function simplifyTemplate(template: SatajoTemplate): IDataObject {
	return {
		id: template.id,
		name: template.name,
		language: template.language,
		category: template.category,
		body_text: template.body_text,
		variables: template.variables,
		variable_examples: template.variable_examples ?? {},
		sendable: template.sendable,
	};
}

/** Line breaks, tabs and repeated spaces replaced by one space. */
export function toSingleLine(text: string): string {
	return text.replace(/\s+/g, ' ').trim();
}

/** Characters of template text kept on each side of a variable in its label. */
const LABEL_CONTEXT_LENGTH = 30;

/** Longest example value shown in a label. */
const LABEL_EXAMPLE_LENGTH = 80;

/**
 * Label of a variable: its number, the example value given when the template was created, then
 * the text of the same line of the template (▢ is the variable),
 * e.g. "{{1}} Example: Marie · Hello ▢, your order…". Each part is left out when it is unknown.
 */
export function variableLabel(bodyText: string, key: string, example?: string): string {
	const parts: string[] = [];

	const exampleText = toSingleLine(example ?? '');
	if (exampleText.length > LABEL_EXAMPLE_LENGTH) {
		parts.push(`Example: ${exampleText.slice(0, LABEL_EXAMPLE_LENGTH).trimEnd()}…`);
	} else if (exampleText !== '') {
		parts.push(`Example: ${exampleText}`);
	}

	const context = variableContext(bodyText, key);
	if (context !== '') parts.push(context);

	return `{{${key}}} ${parts.join(' · ')}`.trimEnd();
}

/** Text around a variable, on its own line of the template. Empty when it says nothing. */
function variableContext(bodyText: string, key: string): string {
	const isVariable = new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`);
	const line = bodyText.split(/\r?\n/).find((text) => isVariable.test(text)) ?? '';
	const match = isVariable.exec(line);
	if (!match) return '';

	// Other variables become "…" and the bold marks of WhatsApp are removed.
	const clean = (part: string) =>
		part.replace(/\{\{[^{}]*\}\}/g, '…').replace(/\*/g, '').replace(/\s+/g, ' ');
	let before = clean(line.slice(0, match.index)).trimStart();
	let after = clean(line.slice(match.index + match[0].length)).trimEnd();
	if (!/[\p{L}\p{Extended_Pictographic}]/u.test(before + after)) return '';

	if (before.length > LABEL_CONTEXT_LENGTH) {
		before = `…${before.slice(-LABEL_CONTEXT_LENGTH).replace(/^\S*\s/, '')}`;
	}
	if (after.length > LABEL_CONTEXT_LENGTH) {
		after = `${after.slice(0, LABEL_CONTEXT_LENGTH).replace(/\s\S*$/, '')}…`;
	}
	return `${before}▢${after}`;
}
