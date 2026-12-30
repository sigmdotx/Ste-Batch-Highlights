import { readFile } from "node:fs/promises";
import { XMLParser } from "fast-xml-parser";
import { SyntaxValidator } from "fast-xml-validator";

export async function readManifest(manifestPath: string): Promise<unknown> {
    const file = await readFile(manifestPath, "utf-8");
    SyntaxValidator.validate(file, {
        allowBooleanAttributes: false,

    });
    const parser = new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: "@_",
        parseAttributeValue: false
    });
    const obj = parser.parse(file);
    return obj;

}