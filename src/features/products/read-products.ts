/** One line of a pasted list. Numbers stay text, because they go into boxes where they can be corrected. */
export interface ProductLine { name: string; price: string; stock: string }

export const PRODUCTS_EXAMPLE = 'Google Review Stand 699 10\nGoogle Review Card 699 20';

/** 699, 1,299 or 1,00,000, with paise if there are any. */
const NUMBER = String.raw`(?:\d{1,3}(?:,\d{2,3})*,\d{3}|\d+)(?:\.\d+)?`;
const GAP = String.raw`[\s,|;:=–-]`;
const PRICE = String.raw`(?:(?:selling\s+price|price|rate|mrp)${GAP}*)?(?:₹|rs\.?|inr)?\s*(${NUMBER})\s*(?:/-|₹|rs\.?|inr)?`;
const STOCK = String.raw`(?:(?:stock|qty|quantity|available)${GAP}*)?(\d+)\s*(?:pcs?|pieces?|nos?|qty|stock)?\.?`;
const BOTH = new RegExp(`^(.*?)${GAP}+${PRICE}${GAP}+${STOCK}$`, 'i');
const ONLY_PRICE = new RegExp(`^(.*?)${GAP}+${PRICE}$`, 'i');
const plain = (n: string) => n.replace(/,/g, '');
const tidy = (name: string) => name.replace(new RegExp(`^${GAP}+|${GAP}+$`, 'g'), '').replace(/\s+/g, ' ');

/**
 * "Google Review Stand 699 10" is a name, a price and the pieces in stock: the last two numbers, so a name may have
 * numbers too. What is missing stays empty and is asked for afterwards.
 */
export const readProducts = (text: string): ProductLine[] =>
  text.split(/\r?\n/).flatMap((raw) => {
    // Bullets and "1." in front of a line are not part of the name.
    const line = raw.trim().replace(/^(?:[-*•]+|\d+[.)])\s+/, '');
    if (!line || (!/\d/.test(line) && /\b(name|product)\b/i.test(line) && /\bprice\b/i.test(line))) return [];
    // name,699,100 from a spreadsheet: here the comma never belongs to a number.
    const cells = line.split(',').map((c) => c.trim());
    if (cells.length > 2 && cells.slice(-2).every((c) => /^\d+(\.\d+)?$/.test(c)) && !/\d$/.test(cells.at(-3)!)) return [{ name: tidy(cells.slice(0, -2).join(', ')), price: cells.at(-2)!, stock: cells.at(-1)! }];
    const both = BOTH.exec(line);
    if (both) return [{ name: tidy(both[1]), price: plain(both[2]), stock: both[3] }];
    const one = ONLY_PRICE.exec(line);
    return [one ? { name: tidy(one[1]), price: plain(one[2]), stock: '' } : { name: tidy(line), price: '', stock: '' }];
  });
