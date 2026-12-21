# Changelog

## 0.3.0

- Message > Send Template: new Attach File field, to send a template with a PDF document, an image or a video in its header. The file comes from a binary field of the previous node. New option File Name (name of the document shown to the contact).
- The template list shows the templates that need a file ("invoice (en) · PDF required").
- Template > Get Many: `header_file_type` added to the simplified output.
- New error messages for a file that is missing, not expected, of the wrong type or too large.
- Sends without a file do not change.

## 0.2.4

- All messages of a failed item are in English: what happened, what to do, and the reason of a refusal by WhatsApp with its code. The French texts of the Satajo API are no longer shown.
- Template > Get Many: new Simplify option (off by default, the output of existing workflows does not change).
- Labels follow the n8n UX guidelines.
- README: example workflow, compatibility, difference with the built-in WhatsApp Business Cloud node.

## 0.2.3

- Variables: each field shows the example value given when the template was created, then the text of the same line of the template ("{{1}} Example: Marie · Hello ▢,").
- README: how to update the node.

## 0.2.2

- Variables: each field shows the text of the template around the variable, and its example value.
- Line breaks, tabs and repeated spaces in a variable are replaced by one space (WhatsApp refuses them). Contact names are cut to 100 characters.
- The template search also looks in the text of the templates.
- Fix: with On Error set to "Continue (using error output)", a failed send now leaves through the error output (it went through the success output).
- A failed item now contains `error` (summary) and `message` (details). `description` and `httpCode` are removed.

## 0.2.1

- Satajo logo for the node and the credential (light and dark themes).
- README: warning that a node runs once per item it receives (use Execute Once and an Idempotency Key).
- GitHub Actions: actions/checkout and actions/setup-node updated to v7.

## 0.2.0

First version published on npm.

- Message > Send Template: template from a list or by ID, recipient by phone number or conversation ID, variables shown for the chosen template, options Contact Name and Idempotency Key, no automatic retry, Continue On Fail support.
- Template > Get Many: approved templates with their variables and example values, Return All and Limit.

## 0.1.0

- Satajo API credential (API key and base URL) and Satajo node without actions (preview, not published).
