# Generated examples

- `octarget-id-42-a4.svg`: current v2 namespace 7, identifier 42 target,
  centered on an A4 portrait page.

The file is a deterministic output of the checked-in CLI and experimental
format version 2. Regenerate it after intentional format changes and review the
SVG golden digest in the test suite.

Generate the A4 example through the CLI:

```bash
octarget encode --namespace 7 --identifier 42 \
  --page a4 --label "Museum object 42" --metadata \
  --output octarget-id-42-a4.svg
```
