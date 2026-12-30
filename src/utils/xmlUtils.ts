export type XmlNode = Record<string, unknown>;

export function asNode(value: unknown): XmlNode | null {
    if (
        typeof value !== 'object' ||
        value === null ||
        Array.isArray(value)
    ) {
        return null;
    }

    return value as XmlNode;
}

export function asArray(value: unknown): unknown[] {
    if (value === undefined || value === null) {
        return [];
    }

    return Array.isArray(value) ? value : [value];
}

export function attr(node: XmlNode, name: string): string | null {
    const value = node[`@_${name}`];

    if (typeof value === 'string' || typeof value === 'number') {
        return String(value);
    }

    return null;
}