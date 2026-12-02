# Security policy

PulseIQ handles clinical narratives, so a defect here can expose patient data rather than only
break a page. This file says how to report one privately. The *design* boundaries it should be
judged against — owner scoping, de-identification, egress rules, the localhost-only CORS stance —
are in [cardio-ai-system/docs/SECURITY.md](cardio-ai-system/docs/SECURITY.md).

## Reporting a vulnerability

**Do not open a public issue for a security or privacy defect.** Use GitHub's private reporting:
**[Security → Report a vulnerability](https://github.com/Aabyyss/PulseIQ-/security/advisories/new)**
on this repository. That opens a private advisory only the maintainer can see, and the discussion
stays there until a fix is published.

If the form is unavailable, open a public issue that says only *"security issue — please enable
private reporting"* and nothing about the defect itself.

A useful report includes:

- what an attacker gains (another account's data, code execution, data leaving the device);
- the affected endpoint, route or file, and the version or commit you tested;
- the smallest reproduction you can manage, with **synthetic** data;
- whether the app was bound to loopback (the documented default) or to a LAN interface.

Please do not include real patient information, and do not test against a deployment that holds
records you did not create.

## What counts

| Severity | Examples |
|---|---|
| High | Cross-account read or write; authentication bypass; a route that returns another owner's screening, consultation or note; SQL or prompt injection that reaches stored data |
| High | De-identification bypass that stores or logs free text containing an identifier the module claims to remove; narrative text or transcripts written to logs |
| Medium | Denial of service on a local endpoint; a session that survives password change or revocation; an export that carries more than its documented fields |
| Medium | A new outbound network call that is not opt-in, not documented in an ADR, or that sends encounter text |
| Low | Hardening that does not by itself grant access (missing header, verbose error, timing signal already mitigated elsewhere) |

## Not security issues

- **Model accuracy, calibration, or a screening result you disagree with.** That is a clinical
  question: open an issue with the narrative (synthetic), the concepts detected, and the expected
  band. [docs/MODEL_EVALUATION.md](cardio-ai-system/docs/MODEL_EVALUATION.md) states what the
  evaluation does and does not establish.
- Findings that require an already-compromised machine, or a browser extension with full page
  access.
- Missing features, and the absence of a feature the docs never promised.
- Reports produced by a scanner with no demonstrated impact.

## Deployment assumption

The server is written to bind **loopback** and its CORS policy is permissive on that basis
(ADR-005, ADR-008). Exposing it to a network, or behind a proxy without TLS, is outside the
hardened configuration — a report that starts "I bound it to 0.0.0.0" is still welcome, but it is
a documentation and hardening gap rather than a break of the documented contract. Reports that
assume a public deployment should say so.

## What to expect

This is a single-maintainer project, so responses are best effort rather than an SLA. You will get
an acknowledgement, an assessment of severity, and — if the report holds — a fix with a test that
fails without it, credited to you unless you ask otherwise. Please give a reasonable window before
disclosing publicly; the advisory is the place to agree that window.

## Supported versions

The tip of `main` is the supported version. There are no maintained release branches, and no
backports: a fix lands as a normal commit with the suite that proves it.
