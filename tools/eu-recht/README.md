# EU law that Switzerland takes over

Builds one PDF per EU act that the Paket Schweiz-EU makes Switzerland take
over, and puts them into yeos with the tag `eu-recht` (the treaty documents
carry `verträge`, which the chat's EU-law switch filters on).

Only acts the package lists in its binding annex sections are included:
"Rechtsakte, auf die Bezug genommen wird" (FZA annexes I–III, electricity
agreement), "Liste der Rechtsakte" (food safety protocol), "integrierte
Rechtsakte" (health agreement), plus the acts that only the EDA overview of the
95 legislative acts names (state aid procedure, land transport). Left out: what
the parties only "berücksichtigen" or "zur Kenntnis nehmen", the state aid acts
the EU applies to itself, acts the adopted acts merely refer to, and the
implementing acts taken over in bulk ("einschliesslich der auf der Grundlage …
integrierten Rechtsakte"), which a Joint Committee decision still has to list.

Each act comes in the version the treaty names: the consolidated version that
holds the amendments the entry lists, or the original act. Where no EU version
matches exactly, the cover page names the amendments in the text that
Switzerland does not take over. The cover page also quotes the treaty entry,
with its adaptations for Switzerland.

```sh
python3 -m venv .venv && .venv/bin/pip install pypdf fpdf2 beautifulsoup4 requests
.venv/bin/python -I eda_acts.py      # the EDA overview -> .cache/eda_acts.json
.venv/bin/python -I select_acts.py   # treaty annexes -> .cache/selection.json
.venv/bin/python -I build.py         # downloads from EU Cellar -> out/*.pdf (takes hours)
```

Upload, either through the yeos API with a key that has `documents:write`
(`upload.py`, dry run without `--apply`), or inside an `eos-api` pod through the
service layer (`pod_ingest.py`, modes `show`, `tag-treaties`, `upload <dir>`):

```sh
P=<ready eos-api pod>
tar cf - -C out --exclude=manifest.json . | kubectl exec -i -n eos $P -- sh -c 'mkdir -p /tmp/eu-upload && tar xf - -C /tmp/eu-upload'
kubectl exec -i -n eos $P -- sh -c 'cd /app && .venv/bin/python - upload /tmp/eu-upload' < pod_ingest.py
```
Both skip files already in the library, so a run can be repeated.
