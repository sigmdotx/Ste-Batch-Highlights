import XMLBuilder from "fast-xml-builder";
import type { XmlNode } from "./xmlUtils.js";

const builder = new XMLBuilder({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    suppressBooleanAttributes: false,
    suppressEmptyNode: true,
    format: false,
});

export function serializeMpdDocument(document: XmlNode): string {
    return builder.build(document);
}