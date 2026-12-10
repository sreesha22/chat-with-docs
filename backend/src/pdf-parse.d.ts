declare module "pdf-parse" {
  type PDFPage = {
    getTextContent(): Promise<{ items: Array<{ str?: string; transform?: number[]; width?: number }> }>;
  };

  type PDFParseOptions = {
    pagerender?: (page: PDFPage) => Promise<string>;
  };

  type PDFParseResult = {
    text: string;
    numpages: number;
  };

  function parse(data: Buffer, options?: PDFParseOptions): Promise<PDFParseResult>;
  export = parse;
}
