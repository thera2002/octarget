import { encodeTarget, type ErrorCorrectionLevel, type TargetPayload } from "@octarget/core";
import { renderTargetSvg } from "@octarget/svg";

const form = element<HTMLFormElement>("generator");
const profile = element<HTMLSelectElement>("profile");
const namespaceField = element<HTMLDivElement>("namespace-field");
const resolverField = element<HTMLDivElement>("resolver-field");
const preview = element<HTMLDivElement>("preview");
const status = element<HTMLParagraphElement>("status");
let currentSvg = "";

profile.addEventListener("change", updateFields);
form.addEventListener("submit", (event) => {
  event.preventDefault();
  generate();
});
element<HTMLButtonElement>("download").addEventListener("click", () => {
  if (currentSvg.length === 0) generate();
  const url = URL.createObjectURL(new Blob([currentSvg], { type: "image/svg+xml" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "octarget-v0.svg";
  anchor.click();
  URL.revokeObjectURL(url);
});
element<HTMLButtonElement>("copy").addEventListener("click", () => {
  void copySvg();
});

async function copySvg(): Promise<void> {
  if (currentSvg.length === 0) generate();
  await navigator.clipboard.writeText(currentSvg);
  status.textContent = "SVG copied to clipboard.";
}

function generate(): void {
  try {
    const payload: TargetPayload =
      profile.value === "id"
        ? {
            type: "id",
            namespace: Number(element<HTMLInputElement>("namespace").value),
            identifier: BigInt(element<HTMLInputElement>("identifier").value)
          }
        : {
            type: "compact-url",
            resolver: element<HTMLInputElement>("resolver").value,
            identifier: element<HTMLInputElement>("identifier").value
          };
    const encoded = encodeTarget({
      payload,
      errorCorrection: element<HTMLSelectElement>("ecc").value as ErrorCorrectionLevel
    });
    currentSvg = renderTargetSvg(encoded, {
      physicalWidthMm: Number(element<HTMLInputElement>("width").value),
      includeHumanLabel: element<HTMLInputElement>("caption").checked
    });
    preview.innerHTML = currentSvg;
    status.textContent = `${encoded.symbols.length} symbols, ${encoded.parityByteLength} ECC bytes.`;
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error);
  }
}

function updateFields(): void {
  const isId = profile.value === "id";
  namespaceField.hidden = !isId;
  resolverField.hidden = isId;
  element<HTMLInputElement>("identifier").value = isId ? "1234" : "object-1234";
}

// The generic captures the expected DOM subtype at each statically known ID.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`Missing #${id}`);
  return found as T;
}

generate();
