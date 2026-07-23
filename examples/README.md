# Generated examples

- `octarget-id-42.svg`: namespace 7, identifier 42, high ECC, 180 mm.
- `octarget-museum-object-1234.svg`: compact resolver `museum`, identifier
  `object-1234`, high ECC, 180 mm.
- `octarget-id-42-a4.svg`: current v1 namespace 7, identifier 42 target,
  centered on an A4 portrait page.

Both files are deterministic outputs of the checked-in CLI and experimental
format version 1. Regenerate them after intentional format changes and review
the SVG golden digest in the test suite.

Generate the A4 example through the CLI:

```bash
octarget encode --profile id --namespace 7 --identifier 42 \
  --page a4 --label "Museum object 42" --metadata \
  --output octarget-id-42-a4.svg
```
