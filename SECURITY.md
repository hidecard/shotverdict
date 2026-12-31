# Security Policy

## Supported versions

Security fixes are applied to the latest released version of ShotVerdict. Please upgrade to the latest release before reporting an issue, in case it has already been fixed.

## Reporting a vulnerability

Please report security vulnerabilities **privately** through GitHub security advisories — do not open a public issue, pull request, or discussion for a suspected vulnerability.

1. Go to the repository's **Security** tab: https://github.com/hidecard/shotverdict/security
2. Choose **Advisories**, then **New draft security advisory** (or "Report a vulnerability" if shown).
3. Describe the issue, the affected version, and the smallest reproduction you can share. Include the impact you believe it has and any suggested fix.

Private vulnerability reporting lets us confirm, fix, and coordinate disclosure with you before details become public. We will acknowledge your report, investigate, and keep you updated on the fix and release timeline through the advisory.

Please give us a reasonable opportunity to release a fix before disclosing the vulnerability publicly. We appreciate responsible disclosure and will credit reporters in the advisory unless you prefer to remain anonymous.

## Scope notes

ShotVerdict runs locally and in CI against pages you point it at. Reports about how it handles untrusted pages, files, command-line input, or its own dependencies are in scope. Vulnerabilities in a site you scanned with ShotVerdict should be reported to that site's owners.
