# n8n-nodes-satajo

This is an n8n community node. It lets you send WhatsApp Business templates through [Satajo](https://dashboard.satajo.fr) in your n8n workflows.

Satajo is a dashboard for WhatsApp Business: conversations, AI agent, templates and team inbox. Messages sent with this node appear in your Satajo conversations, like messages sent from the dashboard.

**Difference with the built-in WhatsApp Business Cloud node:** that node calls the API of Meta directly, with your own Meta app and token. This node calls the API of Satajo: there is no Meta app or token to manage, and the message is saved in the Satajo conversation of the contact, where your team sees it. Use it if your company works with Satajo.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/n8n-community-license/) workflow automation platform.

[Installation](#installation)
[Operations](#operations)
[Credentials](#credentials)
[Usage](#usage)
[Example workflow](#example-workflow)
[Compatibility](#compatibility)
[Resources](#resources)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation.

To update the node, open **Settings > Community nodes** and select **Update**. Close your open workflow tabs first, or reload them afterwards: a tab that stays open during the update may show the node as not installed. The settings of your nodes are kept.

## Operations

**Message**

- **Send Template**: send an approved WhatsApp template to a phone number or to an existing Satajo conversation. The variables of the chosen template are shown as fields, with an example value and the template text around each one. A template with a PDF document, an image or a video in its header is sent with the file of the previous node. Options: contact name (for a new conversation), file name and Idempotency Key (prevents duplicates).

**Template**

- **Get Many**: get the approved templates of your company, with their variables, example values, the file expected in the header (`header_file_type`: `document`, `image`, `video` or `null`) and whether the API can send them (`sendable`). Turn on **Simplify** to return only the most useful fields. The raw data also contains `unsupported_reason`, a text written in French by Satajo.

## Credentials

You need a Satajo account with an active subscription.

1. In Satajo, open **Integrations > API keys** (admins only) and create a key. It starts with `sat_live_` and is shown only once.
2. In n8n, create a **Satajo API** credential and paste the key. Keep the default Base URL.

A key identifies your company, not a person. Revoke it in Satajo if it leaks.

## Usage

> **Warning: one send per item.** An n8n node runs once for each item it receives. If Send Template comes after a node that outputs 15 items, it sends the template 15 times. To send a single message:
>
> - connect the node directly to the trigger, or
> - turn on **Execute Once** in the node's Settings, and
> - always set an **Idempotency Key**, so that a repeated run never sends the same message twice.

- Only approved templates are listed. Templates with a location header, a variable in the header, named variables, a button with a variable, or authentication templates cannot be sent by the API yet.
- Phone numbers use the international format: `+33612345678`.
- **Contact Name**: name shown in Satajo when the send creates a new conversation. It is never sent to the contact.
- Line breaks and tabs in a variable are replaced by spaces, because WhatsApp refuses them. An empty variable is refused: give a fallback value.
- After an update of the node, or a change of the template, use the refresh option of the Variables field to reload the labels.
- **Idempotency Key**: use an ID from the source event (order ID, form answer ID...), never the current time. A second send with the same key returns the first message with `already_sent: true` and sends nothing.
- The node never retries a send by itself. Avoid the n8n "Retry On Fail" setting without an Idempotency Key: a template refused by WhatsApp and retried creates several failed messages.
- Limits: 30 sends (10 with a file) and 60 reads per minute per company.
- To keep the workflow running when a send fails, open Settings > On Error and choose **Continue (using error output)**: failed sends leave through the error output, with `error` (what happened) and `message` (what to do, with the WhatsApp code when WhatsApp refused the template).

### Send a template with a file

The template list shows the templates that need a file, for example `invoice (en) · PDF required`. For these templates:

1. Put a node that outputs the file before this node (HTTP Request, Google Drive, Read/Write Files from Disk...).
2. Turn on **Attach File**.
3. In **Input Binary Field**, give the name of the binary field that contains the file. It is `data` in most nodes.
4. Optional: in **Options > File Name**, give the name of the document shown to the contact. By default, it is the name of the file. An image or a video has no visible name.

| Template header | Accepted files | Maximum size |
| --- | --- | --- |
| Document | PDF | 16 MB |
| Image | JPEG, PNG | 5 MB |
| Video | MP4 | 16 MB |

Satajo reads the type in the content of the file, not in its name. Links to a file are not accepted: the file itself is sent, and Satajo keeps it in a private storage.

## Example workflow

Send a WhatsApp confirmation for each new order. Copy this JSON and paste it on the n8n canvas:

```json
{
  "nodes": [
    {
      "parameters": {
        "httpMethod": "POST",
        "path": "satajo-order-example",
        "authentication": "headerAuth",
        "options": {}
      },
      "id": "7d0f3c52-5b0e-4a55-9a35-0c1f6f1d2a01",
      "name": "New Order",
      "type": "n8n-nodes-base.webhook",
      "typeVersion": 2,
      "position": [0, 0]
    },
    {
      "parameters": {
        "resource": "message",
        "operation": "sendTemplate",
        "templateId": { "__rl": true, "mode": "list", "value": "" },
        "recipientType": "phone",
        "phoneNumber": "={{ $json.body.phone }}",
        "variables": { "mappingMode": "defineBelow", "value": null },
        "options": {
          "contactName": "={{ $json.body.customer_name }}",
          "idempotencyKey": "=order-{{ $json.body.order_id }}"
        }
      },
      "id": "7d0f3c52-5b0e-4a55-9a35-0c1f6f1d2a02",
      "name": "Send Order Confirmation",
      "type": "n8n-nodes-satajo.satajo",
      "typeVersion": 1,
      "position": [240, 0]
    }
  ],
  "connections": {
    "New Order": {
      "main": [[{ "node": "Send Order Confirmation", "type": "main", "index": 0 }]]
    }
  }
}
```

Then:

1. In **New Order**, choose a Header Auth credential, so that only your shop can call the webhook.
2. In **Send Order Confirmation**, choose your Satajo API credential and a template, then fill in the variables, for example with `{{ $json.body.customer_name }}`.
3. Call the webhook with a body like this one. Use your own phone number for the test: the message is really sent.

```json
{ "order_id": "1234", "customer_name": "Marie", "phone": "+33612345678" }
```

The node returns `message_id`, `conversation_id`, `wamid`, `status` and `already_sent`. A second call with the same `order_id` sends nothing and returns `already_sent: true`.

## Compatibility

Tested with n8n 2.43.7.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [Satajo](https://dashboard.satajo.fr)
