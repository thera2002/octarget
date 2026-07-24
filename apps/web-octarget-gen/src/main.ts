import { encodeTarget } from "@octarget/core";
import { renderTargetSvg } from "@octarget/svg";

const form = element<HTMLFormElement>("generator");
const preview = element<HTMLDivElement>("preview");
const status = element<HTMLParagraphElement>("status");
let currentSvg = "";

form.addEventListener("submit", (event) => {
  event.preventDefault();
  generate();
});
element<HTMLButtonElement>("download").addEventListener("click", () => {
  if (currentSvg.length === 0) generate();
  const url = URL.createObjectURL(new Blob([currentSvg], { type: "image/svg+xml" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "octarget-v2.svg";
  anchor.click();
  URL.revokeObjectURL(url);
});
element<HTMLButtonElement>("copy").addEventListener("click", () => void copySvg());

async function copySvg(): Promise<void> {
  if (currentSvg.length === 0) generate();
  await navigator.clipboard.writeText(currentSvg);
  status.textContent = "SVG copied to clipboard.";
}

function generate(): void {
  try {
    const encoded = encodeTarget({
      payload: {
        type: "id",
        namespace: Number(element<HTMLInputElement>("namespace").value),
        identifier: BigInt(element<HTMLInputElement>("identifier").value)
      }
    });
    const label = element<HTMLInputElement>("label").value.trim();
    currentSvg = renderTargetSvg(encoded, {
      physicalWidthMm: Number(element<HTMLInputElement>("width").value),
      ...(element<HTMLInputElement>("a4").checked ? { page: "a4-portrait" } : {}),
      includeHumanLabel: element<HTMLInputElement>("caption").checked,
      ...(label.length > 0 ? { label } : {})
    });
    preview.innerHTML = currentSvg;
    status.textContent = `${encoded.symbols.length} large symbols, ${encoded.parityByteLength} ECC bytes.`;
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error);
  }
}

// The generic expresses the expected DOM subtype at each statically known ID.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`Missing #${id}`);
  return found as T;
}

generate();
