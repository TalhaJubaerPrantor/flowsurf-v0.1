import { NextRequest, NextResponse } from 'next/server';
import puppeteer from 'puppeteer';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { url } = body;

    if (!url) {
      return NextResponse.json({ error: 'URL is required' }, { status: 400 });
    }

    try {
      new URL(url);
    } catch {
      return NextResponse.json({ error: 'Invalid URL provided' }, { status: 400 });
    }

    console.log(`Starting PDF generation for URL: ${url}`);

    // Launch headless browser
    const browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const page = await browser.newPage();

    // Set viewport to a reasonable size for desktop view
    await page.setViewport({ width: 1200, height: 800 });

    // Navigate to URL and wait for network to be idle
    // Timeout set to 30 seconds
    await page.goto(url, {
      waitUntil: 'networkidle0',
      timeout: 30000,
    });

    // Clean up the page by hiding common header/footer elements
    await page.addStyleTag({
      content: `
        header, footer, nav, 
        .header, .footer, .navigation, .nav, .site-header, .site-footer,
        #header, #footer, #nav,
        [role="banner"], [role="contentinfo"], [role="navigation"],
        .cookie-banner, #cookie-banner, .cookies, #onetrust-banner-sdk
        {
          display: none !important;
        }
      `,
    });

    // Generate PDF
    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: {
        top: '20px',
        bottom: '20px',
        left: '20px',
        right: '20px',
      },
    });

    await browser.close();

    console.log(`PDF generated successfully for ${url}`);

    // Return the PDF as a binary response
    return new NextResponse(Buffer.from(pdfBuffer) as any, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="webpage.pdf"`,
      },
    });
  } catch (error) {
    console.error('Error generating PDF:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to generate PDF' },
      { status: 500 }
    );
  }
}
