import type { IDataObject } from 'n8n-workflow';

/**
 * English explanation of the WhatsApp error codes returned by Satajo in `details.failure_code`.
 * The messages of the Satajo API are in French: the node never shows them.
 */
const WHATSAPP_REASONS: Array<{ codes: number[]; text: string }> = [
	{
		codes: [131042],
		text: 'Your WhatsApp Business account has no valid payment method. Add one in Meta Business Suite, then send again.',
	},
	{
		codes: [131026],
		text: 'This number does not use WhatsApp, or its app is not up to date.',
	},
	{
		codes: [131049],
		text: 'WhatsApp limits the marketing messages each person receives. Wait at least 24 hours before sending again.',
	},
	{
		codes: [131050],
		text: 'This contact chose to stop receiving your marketing messages.',
	},
	{
		codes: [131056],
		text: 'Too many messages were sent to this contact in a short time. Wait a few minutes.',
	},
	{
		codes: [132001],
		text: 'The template does not exist in this language, or Meta has not approved it yet.',
	},
	{
		codes: [132000, 132012, 132018],
		text: 'The variables do not match the template. Refresh the \'Variables\' field, then fill in every variable.',
	},
	{
		codes: [132007],
		text: 'The content of the template does not follow the WhatsApp rules.',
	},
	{
		codes: [132015],
		text: 'Meta paused this template because of its low quality. Edit it or use another one.',
	},
	{
		codes: [132016],
		text: 'Meta disabled this template permanently. Create a new one with a different text.',
	},
	{
		codes: [131048, 131064],
		text: 'Meta limits the sends of your number (messages reported or blocked). Check the quality of your number in WhatsApp Manager.',
	},
	{
		codes: [131031, 368],
		text: 'Meta restricted your WhatsApp Business account. Check Meta Business Suite.',
	},
	{
		codes: [130497],
		text: 'Your account is not allowed to message the country of this contact.',
	},
	{
		codes: [130403],
		text: 'This contact is blocked on your WhatsApp account.',
	},
	{
		codes: [131021],
		text: 'The sender and the recipient are the same number. Use another recipient.',
	},
	{
		codes: [130429, 80007, 4],
		text: 'Too many messages were sent at the same time. Retry in a few minutes.',
	},
	{
		codes: [131000, 1, 2, 131016, 133004, 131057, 2494100],
		text: 'WhatsApp is temporarily unavailable. Retry in a few minutes.',
	},
	{
		codes: [190, 0, 10, 200, 131005],
		text: 'The connection between Satajo and WhatsApp is no longer valid. Contact the Satajo support.',
	},
	{
		codes: [133010, 131045, 33],
		text: 'Your number is no longer registered on WhatsApp. Contact the Satajo support.',
	},
];

const REASON_BY_CODE = new Map<number, string>(
	WHATSAPP_REASONS.flatMap(({ codes, text }) =>
		codes.map((code) => [code, text] as [number, string]),
	),
);

/** Refusal by WhatsApp: known reason, otherwise where to find it. Always with the code. */
function whatsAppDescription(failureCode: number): string {
	const reason =
		REASON_BY_CODE.get(failureCode) ??
		'Open the conversation in Satajo to read the reason given by WhatsApp.';
	return `${reason} (WhatsApp code ${failureCode})`;
}

/** "1, 2" from a list of variable names, or an empty string. */
function joinNames(value: unknown): string {
	return Array.isArray(value) ? value.map(String).join(', ') : '';
}

const HEADER_FILES: Record<string, string> = {
	document: 'a PDF document',
	image: 'a JPEG or PNG image',
	video: 'an MP4 video',
};

/** File missing, not expected, or of the wrong type. */
function headerFileDescription(headerFileType: unknown): string {
	if (headerFileType === null) {
		return 'Turn off \'Attach File\', or choose a template with a file in its header.';
	}
	const expected = HEADER_FILES[String(headerFileType)] ?? 'a file';
	return `This template needs ${expected}. Turn on 'Attach File' and check the file of the previous node: Satajo reads the type in the content of the file, not in its name.`;
}

/** Invalid request: the variables or the fields to correct, when Satajo names them. */
function invalidRequestDescription(details: IDataObject): string {
	if (details.header_file_type !== undefined) return headerFileDescription(details.header_file_type);

	const parts: string[] = [];

	const missing = joinNames(details.missing);
	if (missing) parts.push(`Missing variables: ${missing}.`);
	const unknown = joinNames(details.unknown);
	if (unknown) parts.push(`Variables that are not in the template: ${unknown}.`);
	if (parts.length > 0) {
		parts.push(
			'Refresh the \'Variables\' field, then give a value to every variable. An empty value is refused.',
		);
		return parts.join(' ');
	}

	const issues = Array.isArray(details.issues) ? (details.issues as IDataObject[]) : [];
	const fields = issues
		.map((issue) => (Array.isArray(issue.path) ? issue.path.map(String).join('.') : ''))
		.filter((path) => path !== '');
	if (fields.length > 0) {
		return `Check these values: ${[...new Set(fields)].join(', ')}. A variable accepts 1024 characters at most.`;
	}

	return 'Check the recipient, the template and the variables.';
}

/** What to do next, in English, for each HTTP status returned by the Satajo API. */
export function descriptionForStatus(status: number, details: IDataObject = {}): string {
	switch (status) {
		case 400:
			return invalidRequestDescription(details);
		case 401:
			return 'Create a key in Satajo, in Integrations > API keys (admins only), then paste it in the Satajo API credential.';
		case 403:
			return typeof details.account_status === 'string'
				? `Check the subscription in Satajo. Current account status: ${details.account_status}.`
				: 'Check the subscription in Satajo.';
		case 404:
			return 'Choose the template again from the list: it must be approved. With \'Conversation ID\', check that the conversation still exists.';
		case 409:
			return 'Check that a WhatsApp number is connected in Satajo. If another send with the same \'Idempotency Key\' is in progress, retry in a few seconds.';
		case 413:
			return 'Use a smaller file: 16 MB at most for a PDF document or an MP4 video, 5 MB at most for a JPEG or PNG image.';
		case 422:
			return typeof details.failure_code === 'number'
				? whatsAppDescription(details.failure_code)
				: 'The API cannot send this template yet: location header, variable in the header or in a button, named variables, or authentication template. Choose another template.';
		case 429:
			return 'Satajo accepts 30 sends (10 with a file) and 60 reads per minute per company. Slow down the workflow, for example with a Loop Over Items node and a Wait node.';
		case 502:
			return 'Check the conversation in Satajo, then retry in a few minutes. If it continues, contact the Satajo support.';
		case 503:
			return 'Nothing was sent. Retry in a few seconds.';
		case 504:
			return 'Check the conversation in Satajo before you retry. With the same \'Idempotency Key\', a template already sent is not sent again.';
		default:
			return 'Retry in a few minutes. If it continues, contact the Satajo support.';
	}
}
