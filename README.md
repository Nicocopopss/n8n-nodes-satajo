# n8n-nodes-satajo

This is an n8n community node. It lets you send WhatsApp Business templates through [Satajo](https://dashboard.satajo.fr) in your n8n workflows.

Satajo is a dashboard for WhatsApp Business: conversations, AI agent, templates and team inbox. Messages sent with this node appear in your Satajo conversations, like messages sent from the dashboard.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/n8n-community-license/) workflow automation platform.

[Installation](#installation)
[Operations](#operations)
[Credentials](#credentials)
[Usage](#usage)
[Resources](#resources)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation.

## Operations

**Message**

- **Send Template**: send an approved WhatsApp template to a phone number or to an existing Satajo conversation. The variables of the chosen template are shown as fields. Options: contact name (for a new conversation) and Idempotency Key (prevents duplicates).

**Template**

- **Get Many**: get the approved templates of your company, with their variables, example values and whether the API can send them (`sendable`).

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

- Only approved templates are listed. Templates with an image, video or document header, a variable in the header, named variables, a button with a variable, or authentication templates cannot be sent by the API yet.
- Phone numbers use the international format: `+33612345678`.
- **Idempotency Key**: use an ID from the source event (order ID, form answer ID...), never the current time. A second send with the same key returns the first message with `already_sent: true` and sends nothing.
- The node never retries a send by itself. Avoid the n8n "Retry On Fail" setting without an Idempotency Key: a template refused by WhatsApp and retried creates several failed messages.
- Limits: 30 sends and 60 reads per minute per company.
- Use "Continue On Fail" (Settings > On Error) to keep the workflow running when a send fails: the error is returned on the item.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [Satajo](https://dashboard.satajo.fr)
