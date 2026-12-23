---
type: Standard
title: "Defending AI agents — controls that limit a manipulated agent"
description: "The defensive controls for AI agents, ordered by how much they reduce damage — least functionality and least privilege, human approval, authorization outside the model, treating model output as untrusted, keeping secrets and controls out of the system prompt, restricting tools on untrusted data, isolation, memory hardening, logging and testing — from OWASP LLM01, LLM02, LLM05, LLM06, LLM07 and MITRE ATLAS mitigations."
status: stable
order: 1503
generated: { by: "claude-opus/5.5", at: 2026-12-23T10:19:32Z }
sources:
  - id: owasp-llm06
    title: "OWASP Top 10 for LLM Applications 2025 — LLM06 Excessive Agency"
    resource: https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM06_ExcessiveAgency.md
  - id: owasp-llm01
    title: "OWASP Top 10 for LLM Applications 2025 — LLM01 Prompt Injection"
    resource: https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM01_PromptInjection.md
  - id: owasp-llm05
    title: "OWASP Top 10 for LLM Applications 2025 — LLM05 Improper Output Handling"
    resource: https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM05_ImproperOutputHandling.md
  - id: owasp-llm07
    title: "OWASP Top 10 for LLM Applications 2025 — LLM07 System Prompt Leakage"
    resource: https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM07_SystemPromptLeakage.md
  - id: owasp-llm02
    title: "OWASP Top 10 for LLM Applications 2025 — LLM02 Sensitive Information Disclosure"
    resource: https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM02_SensitiveInformationDisclosure.md
  - id: atlas-mitigations
    title: "MITRE ATLAS — mitigations AML.M0020, M0024, M0026 to M0033"
    resource: https://atlas.mitre.org/mitigations/
ksor:
  audience: [public]
  owner: human:naveed
  approval: { by: "human:naveed", at: 2026-12-23T10:33:16Z }
---

> [!NOTE]
> **In plain words.** You cannot fully stop a model from being talked into
> things. You can stop a talked-into model from doing much harm. Give the
> agent only the tools and permissions the job needs, make a human approve
> anything with real consequences, check permissions in code instead of
> asking the model, and treat whatever the model writes as untrusted input to
> the next system.

## Start from the right assumption

OWASP states that "it is unclear if there are fool-proof methods of
prevention for prompt injection", and offers measures that "mitigate the
impact".[^owasp-llm01] OWASP LLM06 separates controls that **prevent**
Excessive Agency from those that only **limit the damage** (logging,
monitoring and rate limiting).[^owasp-llm06] The order below follows that
logic: reach first, detection last.

## Least functionality — fewer, narrower tools

From OWASP LLM06:[^owasp-llm06]

- **Minimize extensions.** If the system does not need to fetch URLs, the
  agent should not be offered that tool.
- **Minimize extension functionality.** A mailbox summariser needs read, not
  delete or send.
- **Avoid open-ended extensions** such as "run a shell command" or "fetch a
  URL". A file-writing tool that only writes files is safer than a shell tool
  that can run any command.
- Remove tools that were trialled and dropped — OWASP lists a plugin left
  available after a better alternative was chosen as a form of excessive
  functionality.

## Least privilege — narrow permissions, user's own context

- **Minimize extension permissions.** A recommendation agent that reads a
  products table needs read access to that table only, enforced by the
  database permissions of the identity the extension uses.[^owasp-llm06]
- **Execute extensions in the user's context.** Actions taken for a user run
  "in the context of that specific user, and with the minimum privileges
  necessary" — for example OAuth with the minimum scope.[^owasp-llm06]
- **Give the application its own tokens.** OWASP LLM01 advises handling
  extensible functions "in code rather than providing them to the
  model".[^owasp-llm01]
- ATLAS mitigations name the same controls for each kind of agent:
  privileged and multi-user agents get RBAC, ABAC and least privilege
  (AML.M0026); an agent acting for one user "should not be granted
  permissions that the user would not be granted" (AML.M0027); shared tools
  receive "the permissions, identities, and restrictions of the AI agent
  calling them" (AML.M0028).[^atlas-mitigations]

## A human approves high-impact actions

OWASP LLM06 calls this **Require user approval**: "Utilise human-in-the-loop
control to require a human to approve high-impact actions before they are
taken."[^owasp-llm06] OWASP LLM01 gives the same control for prompt
injection.[^owasp-llm01]

ATLAS **AML.M0029 Human In-the-Loop for AI Agent Actions** adds two useful
points: audit agents may assist, "but final adjudication should be conducted
by a human decision-maker"; and oversight should follow "the degree of
consequence of the task at hand" — light for minor repetitive tasks, approval
from multiple stakeholders where consequences are significant.[^atlas-mitigations]

## Authorization lives outside the model

- **Complete mediation.** "Implement authorization in downstream systems
  rather than relying on an LLM to decide if an action is allowed or
  not."[^owasp-llm06]
- OWASP LLM07 is blunter: privilege separation and authorization bounds checks
  "must not be delegated to the LLM, either through the system prompt or
  otherwise", because they must happen "in a deterministic, auditable
  manner". Tasks needing different levels of access should use multiple
  agents, "each configured with the least privileges needed".[^owasp-llm07]

## Restrict tools once untrusted data is in context

ATLAS **AML.M0030 Restrict AI Agent Tool Invocation on Untrusted Data**:
untrusted data can carry prompt injections that invoke tools, so tool
invocation should be "restricted or limited when untrusted data enters the
LLM's context" — block automatic invocation or require confirmation, and for
high-consequence actions "always" require confirmation.[^atlas-mitigations]
OWASP LLM01 makes the matching input-side control: **segregate and identify
external content** — "Separate and clearly denote untrusted
content".[^owasp-llm01]

## Treat model output as untrusted input

OWASP LLM05 **Improper Output Handling** is insufficient validation and
sanitization of LLM output "before they are passed downstream". Because
output can be steered by the prompt, this is "similar to providing users
indirect access to additional functionality", and can lead to XSS, CSRF,
SSRF, privilege escalation or remote code execution.[^owasp-llm05]

| If model output goes into | The risk OWASP names | Control |
|---|---|---|
| A shell, `exec` or `eval` | Remote code execution | Never pass it; use narrow tools |
| A browser (JavaScript or Markdown) | XSS | Encode output; strict Content Security Policy |
| A SQL query | SQL injection | Parameterized queries or prepared statements |
| A file path | Path traversal | Sanitise and constrain paths |
| An email template | Phishing | Escape the content |

Rows from OWASP LLM05's examples and mitigations; its first mitigation is to
"Treat the model as any other user, adopting a zero-trust
approach".[^owasp-llm05] ATLAS **AML.M0033** asks for validation of tool
inputs and outputs — common format, schema validation, checks for sensitive
leakage, sanitization — and that it be "performed external to the AI
agent".[^atlas-mitigations] OWASP LLM01 also asks to **define and validate
expected output formats** "using deterministic code".[^owasp-llm01]

## Do not put secrets or controls in the system prompt

OWASP LLM07 holds that "the system prompt should not be considered a secret,
nor should it be used as a security control".[^owasp-llm07] Its four
mitigations:[^owasp-llm07]

1. **Separate sensitive data from system prompts** — no API keys, auth keys,
   database names, user roles or permission structure.
2. **Avoid reliance on system prompts for strict behavior control** — rely on
   systems outside the LLM.
3. **Implement guardrails** outside the LLM — an independent system that
   inspects output.
4. **Enforce security controls independently from the LLM.**

ATLAS draws the same line between **guidelines** (instructions in the system
prompt, AML.M0021) and **guardrails** (controls "placed between a generative AI
model and the output shared with the user", AML.M0020).[^atlas-mitigations]

## Protect sensitive data the agent can reach

OWASP LLM02 lists the access controls that apply to agents: **enforce strict
access controls** on the principle of least privilege, and **restrict data
sources** — "Limit model access to external data sources".[^owasp-llm02] It
also lists data sanitization — "scrubbing or masking sensitive content" — and
robust input validation.[^owasp-llm02] This handbook applies masking before
any LLM call; see [data handling](../rules-map/data-handling.md).

## Isolate, harden memory, rate limit

- **Segmentation** (AML.M0032): API access, container isolation, code
  execution sandboxing and rate limiting of tool invocation; a sandbox built
  "from a clean base image before each run".[^atlas-mitigations]
- **Memory hardening** (AML.M0031): require external authentication and
  validation for memory updates, check retrieved memories before acting on
  them, and monitor and remediate poisoned memory.[^atlas-mitigations]
- **Rate limiting** reduces how many undesirable actions can happen before
  monitoring catches them.[^owasp-llm06]

## Log everything the agent does, and test it

- **AI Telemetry Logging** (AML.M0024): log model inputs and outputs and, for
  agents, "the intermediate steps of agentic actions and decisions, data
  access and tool use, installation commands, and identity of the
  agent".[^atlas-mitigations]
- OWASP LLM06: log and monitor extension and downstream activity to see where
  undesirable actions happen.[^owasp-llm06]
- OWASP LLM01: **conduct adversarial testing and attack simulations**,
  "treating the model as an untrusted user".[^owasp-llm01]

## Control checklist

| # | Control | Source |
|---|---|---|
| 1 | Only the tools the task needs; no open-ended tools | OWASP LLM06 |
| 2 | Narrowest permission and scope; run as the user | OWASP LLM06, ATLAS AML.M0026 to AML.M0028 |
| 3 | Human approves high-impact actions | OWASP LLM06, ATLAS AML.M0029 |
| 4 | Authorization enforced outside the model | OWASP LLM06, OWASP LLM07 |
| 5 | Tools restricted once untrusted data is in context | ATLAS AML.M0030 |
| 6 | Model output validated and encoded before use | OWASP LLM05, ATLAS AML.M0033 |
| 7 | No secrets or controls in the system prompt | OWASP LLM07 |
| 8 | Sensitive data masked; data sources restricted | OWASP LLM02 |
| 9 | Isolation, memory hardening, rate limits | ATLAS AML.M0031, AML.M0032 |
| 10 | Full agent telemetry; adversarial testing | ATLAS AML.M0024, OWASP LLM01 |

## For the agent

| Rule | Control it applies |
|---|---|
| Hold no write, send or delete tools | Least functionality |
| Never decide your own permissions; a refused tool call stays refused | Authorization outside the model |
| Output is a suggestion for a human, never an action | Human approval — see [invariants](../rules-map/invariants.md) |
| Return only the agreed triage-note format | Validated output formats |
| Never place secrets, hostnames or user names in output | Sensitive data protection, masking |

## Related pages

- [Prompt injection](prompt-injection.md)
- [Attacks on AI agents](agent-attack-techniques.md)
- [AI agents in the SOC](ai-agents-in-the-soc.md)
- [MCP security](mcp-security.md)
- [Data handling](../rules-map/data-handling.md)

[^owasp-llm06]: OWASP Top 10 for LLM Applications 2025, LLM06 Excessive Agency. https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM06_ExcessiveAgency.md
[^owasp-llm01]: OWASP Top 10 for LLM Applications 2025, LLM01 Prompt Injection. https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM01_PromptInjection.md
[^owasp-llm05]: OWASP Top 10 for LLM Applications 2025, LLM05 Improper Output Handling. https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM05_ImproperOutputHandling.md
[^owasp-llm07]: OWASP Top 10 for LLM Applications 2025, LLM07 System Prompt Leakage. https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM07_SystemPromptLeakage.md
[^owasp-llm02]: OWASP Top 10 for LLM Applications 2025, LLM02 Sensitive Information Disclosure. https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM02_SensitiveInformationDisclosure.md
[^atlas-mitigations]: MITRE ATLAS mitigations AML.M0020 Generative AI Guardrails, AML.M0021 Generative AI Guidelines, AML.M0024 AI Telemetry Logging, AML.M0026 Privileged AI Agent Permissions Configuration, AML.M0027 Single-User AI Agent Permissions Configuration, AML.M0028 AI Agent Tools Permissions Configuration, AML.M0029 Human In-the-Loop for AI Agent Actions, AML.M0030 Restrict AI Agent Tool Invocation on Untrusted Data, AML.M0031 Memory Hardening, AML.M0032 Segmentation of AI Agent Components, AML.M0033 Input and Output Validation for AI Agent Components. https://atlas.mitre.org/mitigations/
