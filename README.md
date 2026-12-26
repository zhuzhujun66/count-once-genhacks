# Count Once

An offline review desk for club sales. Compare overlapping CSV exports, check conflicting quantities against their source rows and carry the decisions to the next shift.

## Try it in 30 seconds

Download the source, unzip it and open [index.html](index.html) in a current desktop browser with JavaScript enabled. The page starts with two fictional exports. It needs no server, account, package installation or API key.

1. See **20 confirmed units** from four orders. Open the two source rows for A001 in the ledger. Two copies of a 12-bag order contribute 12.
2. Review **A002**. Try **Use 2 units** to get 22. Select **Undo** to go back to 20. Suppose the booth confirms five ribbons. Choose **Use 5 units** to get 25. Open the two source rows and expand **Decision history**.
3. Check **A006**. Its quantity of −1 remains on hold. The confirmed count is partial.
4. Select **Export report**. The counted items are 12 tote bags, 9 ribbons and 4 cards. Download the ledger or the row-by-row evidence.
5. Select **Save review file**. In a fresh copy of the page, use **Open CSVs** → **Open a saved review** to replay your decisions. You can still undo the last one.

To test actual file input, select [morning.csv](examples/morning.csv) and [afternoon.csv](examples/afternoon.csv) together. Their columns are in different orders. The same two files are embedded in the page.

## Data contract

Each ID represents one whole order for one item at one booth. IDs must be unique across all booths for this batch. Multiple line items, returns and adjustments need a different model. Use fictional data for evaluation.

```csv
order_id,item,booth,units
A001,Tote bag,South booth,12
A002,Ribbon,South booth,2
```

- Choose 1–16 differently named UTF-8 CSV files. The combined limit is 5 MB and 20,000 data records. Each file needs at least one data record. Each cell is limited to 200 UTF-16 code units.
- Provide exactly those four headers in any order. The parser handles a byte order mark, quoted commas, doubled quotes and quoted line breaks. The header is record 1. A quoted multiline value belongs to one logical record.
- Header case and surrounding whitespace are ignored. Other accepted header names include `order`, `order id`, `qty`, `quantity`, `订单号`, `商品`, `品名`, `商品名称`, `门店`, `店铺`, `摊位` and `数量`.
- Values are trimmed. IDs and labels are compared as case-sensitive text. IDs such as 007 and 7 remain distinct inside the app. Units are whole numbers from 1 to 999,999 written without signs, leading zeros or separators.
- A structural error rejects the incoming batch before replacing the current review. Missing IDs are held individually. An invalid field on any matching row, inconsistent items or inconsistent booths keep that order out of the count. Correct the inputs and reload the entire batch to clear these holds.

## How the count works

The page has three inline scripts. The first is a pure reconciliation engine. The second embeds the sample. The third renders the review queue, evidence slips, searchable ledger, dialogs and reports.

1. Parse records and preserve each filename and logical row number. Group by order ID using a Map.
2. Hold invalid groups. Within each eligible group, collapse equal quantities into candidates while keeping all original rows. If every quantity agrees, count that quantity once. If several values remain, show the effect of each and wait for a person to choose. File order and frequency never settle a conflict.
3. Record each choice as a reference to a group and one source row. Undo removes the most recent active choice. Recompute totals from eligible rows and the active choices. Loading a review parses the stored CSV text again and checks the choices against those rows. The format does not authenticate who created or edited a file.

## Outputs and privacy

- **Ledger CSV** has one row per order. Sum only `counted_units`. A hold has an empty count. The source columns identify the selected row, or the first identical copy for a clean order.
- **Source CSV** retains one entry per input row and explains its disposition. Summing this file would double count orders. Its rows are grouped by order ID.
- **Review JSON** contains the original CSV text and decision history in plain text. Keep it private. A saved file is a snapshot, with no synchronization or automatic saving. Refreshing or closing the page discards unsaved changes.
- The page uses the browser File, TextDecoder and Blob APIs. Its content security policy blocks network connections. No analytics or remote scripts are used. Exported text with common spreadsheet formula prefixes receives a leading apostrophe. Import IDs as text in spreadsheet software to preserve leading zeros.

## Tests

With Node.js 20 or newer, run this command from the extracted folder. The browser app itself does not require Node.

```sh
node --test test/count-once.test.cjs
```

The tests extract the exact engine shipped in the HTML file. They cover CSV edge cases, invalid data, event replay, spreadsheet formula prefixes, 20,000 input rows and 250 generated batches checked against a separate grouping calculation.

## Build notes and attribution

Created during the GenHacks 2026 submission window for the Open track. This is a new browser implementation of a two-export example explored in a small local Python prototype during the same window. All sample data is synthetic.

OpenAI Codex provided substantial AI assistance with design, implementation, sample data, testing, documentation and demo production. OpenAI Image Generation supplied an interface concept and the separate gallery cover. The functional page uses original HTML, CSS, JavaScript and inline SVG, with system fonts and no third-party runtime libraries. The video uses rendered application states, edited cursor cues and captions, and selected columns from a tested CSV download. No AI model runs when a user reviews an order.
