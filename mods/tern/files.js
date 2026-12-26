// Files in the composer: `@` lists those of the chat's folder, and pictures go with the message
// (the clip button, a drop, or a paste). The bridge (bridge/files.mjs) looks them up and reads them.
import { pickFiles } from "herdr";
import { api } from "./api.js";

const PICTURE = /\.(png|jpe?g|gif|webp)$/i;

/** The `@word` the cursor stands at the end of: {from, to, words}, or null. */
export function mentionAt(text, at) {
  const m = /(?:^|\s)@([^\s@"]*)$/.exec(text.slice(0, at));
  return m ? { from: at - m[1].length - 1, to: at, words: m[1] } : null;
}

function cursor(view) {
  const s = view.input.selected_range(), text = view.input.value();
  if (s.start !== s.end || view.recall.on(text)) return null;
  // Enter has put its line break in before it is heard of: the word before it is meant.
  const m = mentionAt(text, text[s.start - 1] === "\n" ? s.start - 1 : s.start);
  return m && { ...m, to: s.start };
}

/** After every change of the text: asks for the files, one question at a time and always the newest. */
export function lookUp(view, cx) {
  const m = cursor(view);
  if (!m) { view.files = null; return; }
  if (view.files?.words === m.words || view.head?.state === "starting") return;
  view.files = { words: m.words, list: view.files?.list ?? [] };
  if (view.looking) return;
  view.looking = true;
  cx.spawn(async (cx) => {
    try {
      for (let words; view.files && view.files.words !== words && !view.gone;) {
        words = view.files.words;
        const { files } = await api("files", { key: view.key, words });
        if (view.files) { view.files.list = files; view.picked = 0; }
        cx.notify();
      }
    } catch (e) { view.files = null; view.problem = e.message; cx.notify(); }
    finally { view.looking = false; }
  });
}

/** The files to choose from now. */
export const mentions = (view) => (view.files?.list.length && cursor(view) ? view.files.list : []);

export function mention(view, cx, path) {
  const m = cursor(view), text = view.input.value();
  if (!m || !path) return;
  const put = `@${/\s/.test(path) ? `"${path}"` : path} `;
  view.files = null;
  view.input.set_value(text.slice(0, m.from) + put + text.slice(m.to));
  view.input.set_selected_range({ start: m.from + put.length, end: m.from + put.length });
  cx.notify();
}

/** Pictures go with the message; of other files the agent gets the path and reads them itself. */
export function addFiles(view, cx, paths) {
  const pictures = paths.filter((p) => PICTURE.test(p)), others = paths.filter((p) => !PICTURE.test(p));
  if (others.length) view.input.replace(others.map((p) => (/\s/.test(p) ? `"${p}"` : p)).join(" ") + " ");
  view.input.focus();
  cx.notify();
  if (pictures.length) cx.spawn(async (cx) => {
    try { for (const path of pictures) await api("picture", { key: view.key, path }); view.problem = null; } catch (e) { view.problem = e.message; }
    cx.notify();
  });
}

export function chooseFiles(view, cx) {
  cx.spawn(async (cx) => {
    try { const paths = await pickFiles({ prompt: "Attach", multiple: true }); if (paths?.length) addFiles(view, cx, paths); } catch (e) { view.problem = e.message; cx.notify(); }
  });
}

/** A paste without text: perhaps there is a picture on the clipboard. */
export function pastePicture(view, cx) {
  cx.spawn(async (cx) => {
    try { await api("paste", { key: view.key }); view.problem = null; } catch (e) { view.problem = e.message; }
    cx.notify();
  });
}
