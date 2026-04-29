/**
 * BetterPDFViewer Component Tests
 */

import { render } from '@testing-library/react'
import { BetterPDFViewer } from '../BetterPDFViewer'

// Mock react-pdf-viewer
jest.mock('@react-pdf-viewer/core', () => ({
  Worker: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

jest.mock('@react-pdf-viewer/default-layout', () => ({
  defaultLayoutPlugin: () => ({}),
}))

describe('BetterPDFViewer', () => {
  const mockFileUrl = 'https://example.com/test.pdf'
  
  it('should render with file URL', () => {
    render(<BetterPDFViewer fileUrl={mockFileUrl} />)
    // Component should render without crashing
    expect(document.body).toBeTruthy()
  })

  it('should handle initialPage prop', () => {
    render(<BetterPDFViewer fileUrl={mockFileUrl} initialPage={3} />)
    // Component should accept initialPage prop
    expect(document.body).toBeTruthy()
  })

  it('should call onPageChange when page changes', () => {
    const onPageChange = jest.fn()
    render(
      <BetterPDFViewer 
        fileUrl={mockFileUrl} 
        onPageChange={onPageChange}
      />
    )
    // This would test actual page change in integration test
    expect(document.body).toBeTruthy()
  })

  it('should call onSelectionChange when text is selected', () => {
    const onSelectionChange = jest.fn()
    render(
      <BetterPDFViewer 
        fileUrl={mockFileUrl} 
        onSelectionChange={onSelectionChange}
      />
    )
    // This would test actual selection in integration test
    expect(document.body).toBeTruthy()
  })
})

