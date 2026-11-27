import "./styles/theme.css";

import { lines, rtl } from "./options";

// `?rtl` sets only `dir="rtl"` on `<html>`, which is all the file manager asks of a page.
if (rtl) {
    document.documentElement.dir = "rtl";
}

// `?lines` sets the flat look's custom properties and lines, keyed off this attribute.
if (lines) {
    document.documentElement.dataset.lines = "";
}
