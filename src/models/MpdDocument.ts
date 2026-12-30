import type { XmlNode } from "../utils/xmlUtils.js";

export type MpdDocument = {
    document: XmlNode;
    mpd: XmlNode;
    period: XmlNode;
};