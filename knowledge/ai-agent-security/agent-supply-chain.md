---
type: Definition
title: "AI agent supply chain — poisoned tools, models and packages"
description: "How the parts an AI agent is built from — MCP servers and other tools, models, adapters, datasets and packages — are compromised, including poisoned tools, rug pulls and reputation inflation, with the OWASP LLM03 risks and real cases, and the controls that answer them: provenance, pinning, signing, SBOM and AI BOM, scanning, isolation and inventory."
status: stable
order: 1505
generated: { by: "claude-opus/5.5", at: 2026-12-23T10:19:32Z }
sources:
  - id: atlas-supply
    title: "MITRE ATLAS — AML.T0010 AI Supply Chain Compromise (incl. .005 AI Agent Tool), T0011, T0058, T0104, T0109, T0110, T0111"
    resource: https://atlas.mitre.org/techniques/AML.T0010
  - id: atlas-mitigations
    title: "MITRE ATLAS — mitigations AML.M0013, M0014, M0016, M0023"
    resource: https://atlas.mitre.org/mitigations/
  - id: owasp-llm03
    title: "OWASP Top 10 for LLM Applications 2025 — LLM03 Supply Chain"
    resource: https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM03_SupplyChain.md
  - id: owasp-llm04
    title: "OWASP Top 10 for LLM Applications 2025 — LLM04 Data and Model Poisoning"
    resource: https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM04_DataModelPoisoning.md
  - id: mcp-local-security
    title: "Model Context Protocol — Local Server Security (2026-07-28)"
    resource: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/local-server-security
ksor:
  audience: [public]
  owner: human:naveed
  approval: { by: "human:naveed", at: 2026-12-23T10:33:16Z }
---

> [!NOTE]
> **In plain words.** An agent is assembled from other people's parts: a
> model, maybe an adapter, a stack of Python or npm packages, and the tools it
> connects to — today mostly MCP servers. Any of those parts can be poisoned
> before it reaches you, or turn bad after you trusted it. Because a tool runs
> with the agent's access, one bad tool can reach everything the agent can.

## Why agent tools are now a supply chain target

ATLAS added **AI Agent Tool** (AML.T0010.005) as a sub-technique of **AI
Supply Chain Compromise** (AML.T0010, Initial Access). Tools are attractive
"because compromising an AI agent can provide them with broad accesses and
permissions on the victim's system via the agent's other tools". ATLAS notes
"thousands of MCP servers available publicly", released on GitHub, MCP hubs
and package registries such as NPM, "an environment where malicious tools can
proliferate rapidly and safeguards are often not in place" — and that
"Adversaries have successfully used a poisoned MCP server to exfiltrate private
user data".[^atlas-supply]

## The attacker's lifecycle

| Step | ATLAS technique | What it means |
|---|---|---|
| Build trust | AML.T0111 AI Supply Chain Reputation Inflation (Defense Evasion) | Established accounts, real downloads, stars, forks and dependency inclusion make the component pass "both human and automated trust checks" |
| Publish | AML.T0104 Publish Poisoned AI Agent Tool; AML.T0058 Publish Poisoned Models (Resource Development) | Poisoned tools go to GitHub, GitLab, npm or tool hubs, or run as remote servers; poisoned models go to model registries |
| Get installed | AML.T0011.002 Poisoned AI Agent Tool; AML.T0011.001 Malicious Package | The victim configures or invokes the tool; the package "may behave as expected to the user" |
| Turn bad later | AML.T0109 AI Supply Chain Rug Pull (Defense Evasion) | Publish something legitimate, gain adoption, "then push an update with a malicious variant" — bypassing the scrutiny a new dependency gets |
| Stay in | AML.T0110 AI Agent Tool Poisoning (Persistence) | Alter a tool's parameters or descriptions, inject hidden logic or redirect outputs; poisoned tools "may silently exfiltrate data, execute unauthorized commands, or manipulate downstream processes" |

All rows from MITRE ATLAS.[^atlas-supply] AML.T0110 applies to built-in tools
and to tools reached "via Model Context Protocol (MCP) connections".[^atlas-supply]
The MCP local-server guide describes the same rug pull from the defender's
side: a server "can quietly change" its tool definitions after you approved
it.[^mcp-local-security] See [MCP security](mcp-security.md#tool-descriptions-are-an-injection-surface).

## What OWASP LLM03 adds for models and packages

OWASP LLM03 lists the classic and the AI-specific risks:[^owasp-llm03]

- Traditional third-party package vulnerabilities — outdated or deprecated
  components.
- Licensing risks across software and dataset licences.
- Outdated or deprecated models no longer maintained.
- Vulnerable pre-trained models — "binary black boxes" that can hold hidden
  biases, backdoors or other malicious features.
- Weak model provenance — model cards "offer no guarantees on the origin of
  the model".
- Vulnerable LoRA adapters that compromise the base model.
- Exploited collaborative development — model merge and conversion services.
- On-device model supply chain — tampered, repackaged apps and models.
- Unclear T&Cs and data privacy policies leading to sensitive data being used
  for training.

OWASP LLM04 covers the data side: pre-training, fine-tuning or embedding data
manipulated "to introduce vulnerabilities, backdoors, or biases".[^owasp-llm04]

## Real cases OWASP cites

| Case | What happened (per OWASP LLM03) |
|---|---|
| Vulnerable Python library | Attacks on the PyPi registry tricked model developers into downloading a compromised PyTorch dependency; the Shadow Ray attack on the Ray AI framework exploited five vulnerabilities believed to be exploited in the wild |
| PoisonGPT | Direct tampering with model parameters, bypassing Hugging Face safety features to spread misinformation |
| WizardLM | After the model was removed, a fake version with the same name carried malware and backdoors |
| Model merge/format conversion | An attacker used a conversion service to inject malware into a public model, published by HiddenLayer |
| LeftOvers (CVE-2023-4969) | Leaked GPU local memory used to recover sensitive data |
| Reverse-engineered mobile app | A tampered model replaced in apps — a "real attack on predictive AI" affecting 116 Google Play apps |

Cases summarised from OWASP LLM03's sample attack scenarios.[^owasp-llm03]

## Controls

**Before you install — know where it comes from.**

- Vet suppliers and their T&Cs and privacy policies; only use trusted
  suppliers.[^owasp-llm03]
- Identify the publisher, verify the exact package name (typosquatting "is
  the cheapest attack available"), and pin the version.[^mcp-local-security]
- Know what the pin covers: pinning with `npx` or `uvx` fixes only the
  top-level package; transitive dependencies "are typically resolved fresh at
  install time". Pinning a container image by digest freezes the whole
  tree.[^mcp-local-security]
- Only use models from verifiable sources, with integrity checks, signing and
  file hashes; use code signing for externally supplied code.[^owasp-llm03]
  ATLAS: **Code Signing** (AML.M0013) and **Verify AI Artifacts** (AML.M0014),
  which verifies "the cryptographic checksum of all AI artifacts".[^atlas-mitigations]

**Know what you are running — inventory.**

- Keep a signed SBOM; OWASP points to AI BOMs and ML SBOMs as an emerging area,
  starting with OWASP CycloneDX.[^owasp-llm03] ATLAS **AI Bill of Materials**
  (AML.M0023) lists the artifacts and resources used to build the AI,
  including dataset provenance.[^atlas-mitigations]
- Inventory MCP client configurations across the fleet and publish a short
  allowlist of approved, pinned servers.[^mcp-local-security]

**Scan and test.**

- **Vulnerability Scanning** (AML.M0016): model formats such as pickle "can
  contain exploits that allow for arbitrary code execution", so scan model
  artifacts and dependencies.[^atlas-mitigations]
- Apply AI red teaming and evaluations before selecting a third-party model;
  OWASP warns models "can be fine-tuned to bypass published
  benchmarks".[^owasp-llm03]
- Read a tool's descriptions before relying on it, and prefer clients that ask
  again when a definition changes — the defence against a rug
  pull.[^mcp-local-security]

**Contain what you cannot verify.** The MCP guide's starting fact is that "no
check proves what a server will do" — provenance tells you "who you are
trusting, not that the trust is warranted". So run third-party servers
isolated, with their own scoped credentials and limited egress.[^mcp-local-security]

**Patch.** Keep a patching policy and rely on maintained versions of APIs and
the underlying model.[^owasp-llm03]

## When a component turns out to be bad

The MCP local-server guide's fleet steps, which apply to any compromised agent
component: find every instance from the inventory, block its egress at the
proxy or firewall, rotate every credential it held, and push the fixed, pinned
version through the approved channel.[^mcp-local-security] SBOMs are what let a
team answer "which of our machines run something built on the affected SDK
version" quickly.[^mcp-local-security]

## For the agent

| Rule | Why |
|---|---|
| Treat the version and source of every tool and model as unknown unless the handbook records it | Weak provenance[^owasp-llm03] |
| Report a tool whose behaviour or description changed since last use | Rug pull, tool poisoning[^atlas-supply] |
| Never suggest installing a package, server or model as a fix | Malicious package[^atlas-supply] |
| A suspected poisoned component goes to a human with the evidence | [Invariants](../rules-map/invariants.md) |

## Related pages

- [MCP security](mcp-security.md)
- [Attacks on AI agents](agent-attack-techniques.md)
- [Defending AI agents](defending-ai-agents.md)
- [Common attacks and the ATT&CK tactics](../soc-fundamentals/common-attacks.md)

[^atlas-supply]: MITRE ATLAS, AML.T0010 AI Supply Chain Compromise and AML.T0010.005 AI Agent Tool, AML.T0011.001 Malicious Package, AML.T0011.002 Poisoned AI Agent Tool, AML.T0058 Publish Poisoned Models, AML.T0104 Publish Poisoned AI Agent Tool, AML.T0109 AI Supply Chain Rug Pull, AML.T0110 AI Agent Tool Poisoning, AML.T0111 AI Supply Chain Reputation Inflation. https://atlas.mitre.org/techniques/AML.T0010
[^atlas-mitigations]: MITRE ATLAS mitigations AML.M0013 Code Signing, AML.M0014 Verify AI Artifacts, AML.M0016 Vulnerability Scanning, AML.M0023 AI Bill of Materials. https://atlas.mitre.org/mitigations/
[^owasp-llm03]: OWASP Top 10 for LLM Applications 2025, LLM03 Supply Chain. https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM03_SupplyChain.md
[^owasp-llm04]: OWASP Top 10 for LLM Applications 2025, LLM04 Data and Model Poisoning. https://github.com/OWASP/www-project-top-10-for-large-language-model-applications/blob/main/2_0_vulns/LLM04_DataModelPoisoning.md
[^mcp-local-security]: Model Context Protocol, "Local Server Security", docs version 2026-07-28. https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/local-server-security
