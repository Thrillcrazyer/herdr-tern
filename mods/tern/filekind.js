// What a file is, in a few kinds and the common languages, each a plain line icon in the text's own gray: a list of files is read by its names.
const ENDS = {
  python: "py pyi pyx ipynb", js: "js jsx mjs cjs", ts: "ts tsx mts cts", ruby: "rb erb rake gemspec", c: "c h", cpp: "cc cpp cxx hh hpp hxx cu cuh", rust: "rs", go: "go", java: "java",
  html: "html htm xhtml", css: "css scss sass less", markdown: "md mdx markdown",
  code: "php kt kts scala cs swift dart lua pl r jl zig asm v sv vhd vhdl sol vue svelte astro sql graphql gql proto tex sty cls bib wgsl glsl",
  text: "txt rst adoc org log pdf doc docx rtf odt ppt pptx key epub hwp hwpx",
  data: "json jsonc json5 jsonl ndjson xml geojson map",
  image: "png jpg jpeg gif webp avif bmp ico icns svg tif tiff heic psd ai eps fig sketch",
  media: "mp4 mov mkv webm avi m4v mp3 wav flac ogg m4a aac",
  box: "zip tar gz tgz bz2 xz zst 7z rar jar whl deb rpm dmg iso exe msi dll so dylib bin wasm onnx pt pth ckpt safetensors gguf npy npz pkl h5 hdf5",
  table: "csv tsv xls xlsx ods parquet arrow feather db sqlite sqlite3",
  config: "yml yaml toml ini conf cfg properties editorconfig gradle cmake mk",
  lock: "lock pem crt cer pub gpg env",
  shell: "sh bash zsh fish ps1 psm1 bat cmd",
};
const NAMES = {
  text: "readme license licence notice copying authors changelog contributing codeowners",
  config: "makefile dockerfile containerfile justfile procfile cmakelists.txt .npmrc .nvmrc .dockerignore .prettierrc .eslintrc",
  lock: "gemfile.lock cargo.lock package-lock.json pnpm-lock.yaml npm-shrinkwrap.json",
  uv: "uv.lock uv.toml", python: "pyproject.toml .python-version requirements.txt pipfile setup.cfg py.typed",
  ruby: "gemfile rakefile", rust: "cargo.toml",
  git: ".gitignore .gitattributes .gitmodules .gitkeep .mailmap",
};
const table = (from) => new Map(Object.entries(from).flatMap(([kind, words]) => words.split(" ").map((w) => [w, kind])));
const byEnd = table(ENDS), byName = table(NAMES);

/** The kind of the file at a path: the name of its icon. */
export function fileKind(path) {
  const name = String(path ?? "").toLowerCase().split(/[\\/]/).pop();
  if (/^\.env(\.|$)/.test(name)) return "lock";
  return byName.get(name) ?? byEnd.get(name.includes(".") ? name.split(".").pop() : "") ?? byName.get(name.split(".")[0]) ?? "file";
}
