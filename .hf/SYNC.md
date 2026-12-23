# Static Space deployment

GitHub main is authoritative. To reproduce the static file set, use a new directory.

    python .hf/build.py hf-site

The workflow first rebuilds generated files where required. Check .hf/space.json when adding assets. Never include secrets, server runtime data or reports. HF_SPACE_WRITE is a repository Actions secret for a dedicated Space write token. HF_OWNER is a repository Actions variable for the HF user or organization. Set the secret first, then the variable and run the workflow on main. Leaving HF_OWNER unset builds without publishing. A fork must explicitly configure its own workflow guard. No automatic removal of remote files is performed. Review obsolete files separately.

The static demo uses opt-in, device-local counters only. No raw user records belong in this repository.
