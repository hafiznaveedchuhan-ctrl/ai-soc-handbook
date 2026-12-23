---
type: Document
title: "AI agent security — overview"
description: "Why AI agents are a new attack surface for a SOC, the four areas this folder covers (break, defend, agents for security, agent supply chain and MCP), and the two public catalogues the pages are built on — the OWASP Top 10 for LLM Applications 2025 and MITRE ATLAS."
status: stable
order: 1500
generated: { by: "claude-opus/5.5", at: 2026-12-23T10:19:32Z }
sources:
  - id: owasp-llm01
    title: "OWASP Top 10 for LLM Applications 2025 — LLM01 Prompt Injection"
    resource: https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM01_PromptInjection.md
  - id: owasp-llm06
    title: "OWASP Top 10 for LLM Applications 2025 — LLM06 Excessive Agency"
    resource: https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM06_ExcessiveAgency.md
  - id: owasp-top10-2025
    title: "OWASP Top 10 for LLM Applications 2025 — the ten entries (2_0_vulns)"
    resource: https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/tree/main/2_0_vulns
  - id: atlas-t0053
    title: "MITRE ATLAS — AML.T0053 AI Agent Tool Invocation"
    resource: https://atlas.mitre.org/techniques/AML.T0053
  - id: mcp-spec-security
    title: "Model Context Protocol specification 2026-07-28 — Security and Trust & Safety"
    resource: https://modelcontextprotocol.io/specification/2026-07-28
ksor:
  audience: [public]
  owner: human:naveed
  approval: { by: "human:naveed", at: 2026-12-23T10:33:16Z }
---

> [!NOTE]
> **In plain words.** An AI agent is a language model that can call tools —
> read mail, query a database, run code, open tickets. That makes it useful,
> and it also makes it a target: an attacker who can put words in front of the
> model may be able to make it use those tools for them. This folder explains
> how agents are attacked, how they are defended, how a SOC uses agents safely,
> and why the tools an agent connects to (MCP servers) are a supply chain of
> their own.

## Why agents change the picture

A plain chatbot can only produce text. An agent can act. OWASP names this
risk **Excessive Agency**: the ability to call functions or other systems
"to undertake actions in response to a prompt", where a damaging action can
follow from "unexpected, ambiguous or manipulated outputs from an LLM,
regardless of what is causing the LLM to malfunction".[^owasp-llm06]

MITRE ATLAS records the same shift from the attacker's side. Its technique
**AI Agent Tool Invocation** (AML.T0053) describes adversaries using their
access to an agent "to invoke tools the agent has access to" — API calls to
integrated services, retrieval of sensitive data, or execution of commands
through a connected interpreter — and notes that agents "may be configured to
have access to tools that are not directly accessible by
users".[^atlas-t0053]

The Model Context Protocol (MCP), the common way agents connect to tools,
states the consequence directly: "Tools represent arbitrary code execution and
must be treated with appropriate caution."[^mcp-spec-security]

## The four areas in this folder

| Area | Question it answers | Page |
|---|---|---|
| Break | How is an agent made to do the attacker's work? | [Prompt injection](prompt-injection.md), [Attacks on AI agents](agent-attack-techniques.md) |
| Defend | Which controls limit what a manipulated agent can do? | [Defending AI agents](defending-ai-agents.md) |
| Agents for security | How does a SOC use an AI agent without handing it the keys? | [AI agents in the SOC](ai-agents-in-the-soc.md) |
| Supply chain and MCP | What happens when the tools themselves are hostile? | [MCP security](mcp-security.md), [AI agent supply chain](agent-supply-chain.md) |

## The two catalogues these pages use

**OWASP Top 10 for LLM Applications 2025** lists ten risk entries, LLM01 to
LLM10:[^owasp-top10-2025]

| ID | Entry | Covered here |
|---|---|---|
| LLM01 | Prompt Injection | Prompt injection |
| LLM02 | Sensitive Information Disclosure | Defending AI agents |
| LLM03 | Supply Chain | AI agent supply chain |
| LLM04 | Data and Model Poisoning | AI agent supply chain (briefly) |
| LLM05 | Improper Output Handling | Defending AI agents |
| LLM06 | Excessive Agency | Defending AI agents |
| LLM07 | System Prompt Leakage | Defending AI agents |
| LLM08 | Vector and Embedding Weaknesses | Attacks on AI agents (RAG poisoning) |
| LLM09 | Misinformation | AI agents in the SOC |
| LLM10 | Unbounded Consumption | Not covered yet |

**MITRE ATLAS** (Adversarial Threat Landscape for AI Systems, version 5.6.0
used here) is MITRE's catalogue of tactics, techniques and mitigations against
AI systems, with IDs of the form `AML.T####` and `AML.M####`.[^atlas-t0053] The pages cite ATLAS IDs the way the
rest of this handbook cites ATT&CK IDs (see
[common attacks](../soc-fundamentals/common-attacks.md)). The prompt-injection
entry itself is mapped by OWASP to ATLAS AML.T0051.000 (direct) and
AML.T0051.001 (indirect).[^owasp-llm01]

## One idea that runs through every page

OWASP is candid that, "given the stochastic influence at the heart of the way
models work, it is unclear if there are fool-proof methods of prevention for
prompt injection".[^owasp-llm01] So the defences that matter most do not try
to make the model incorruptible. They limit what a corrupted model can reach:
fewer tools, narrower permissions, a human approving high-impact actions, and
authorization checked outside the model.[^owasp-llm06]

## For the agent

| When asked about | Read |
|---|---|
| "Ignore previous instructions", hidden text, poisoned documents | [Prompt injection](prompt-injection.md) |
| An agent that sent, deleted or leaked something it should not have | [Attacks on AI agents](agent-attack-techniques.md), [Defending AI agents](defending-ai-agents.md) |
| How the triage agent in this SOC is allowed to behave | [AI agents in the SOC](ai-agents-in-the-soc.md), [Invariants](../rules-map/invariants.md) |
| An MCP server, a tool description, a token, a local server | [MCP security](mcp-security.md) |
| A model, package, adapter or tool that may be tampered | [AI agent supply chain](agent-supply-chain.md) |

## Related pages

- [Invariants — rules that are never broken](../rules-map/invariants.md)
- [Data handling](../rules-map/data-handling.md)
- [Common attacks and the ATT&CK tactics](../soc-fundamentals/common-attacks.md)

[^owasp-llm01]: OWASP Top 10 for LLM Applications 2025, LLM01 Prompt Injection. https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM01_PromptInjection.md
[^owasp-llm06]: OWASP Top 10 for LLM Applications 2025, LLM06 Excessive Agency. https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM06_ExcessiveAgency.md
[^owasp-top10-2025]: OWASP Top 10 for LLM Applications 2025, entries LLM01 to LLM10. https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/tree/main/2_0_vulns
[^atlas-t0053]: MITRE ATLAS, AML.T0053 AI Agent Tool Invocation. https://atlas.mitre.org/techniques/AML.T0053
[^mcp-spec-security]: Model Context Protocol specification, version 2026-07-28, "Security and Trust & Safety". https://modelcontextprotocol.io/specification/2026-07-28
