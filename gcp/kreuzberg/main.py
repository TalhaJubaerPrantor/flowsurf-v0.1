"""
FlowSurf Kreuzberg Service - GCP Cloud Run Deployment

Document extraction using Kreuzberg library.
Supports PDF, DOCX, PPTX, XLSX, images with OCR.
"""

from fastapi import FastAPI, File, UploadFile, Form, HTTPException
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
import tempfile
import time
import os
import asyncio
from pathlib import Path
from typing import List, Optional
from pydantic import BaseModel
import logging

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Initialize FastAPI app
app = FastAPI(
    title="FlowSurf Kreuzberg Service",
    description="Document extraction using Kreuzberg library",
    version="1.0.0"
)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configuration from environment
OCR_BACKEND = os.getenv("OCR_BACKEND", "tesseract")
OCR_LANGUAGE = os.getenv("OCR_LANGUAGE", "eng")
MAX_FILE_SIZE_MB = int(os.getenv("MAX_FILE_SIZE_MB", "100"))
CHUNK_SIZE = int(os.getenv("CHUNK_SIZE", "512"))
CHUNK_OVERLAP = int(os.getenv("CHUNK_OVERLAP", "50"))
CHUNKING_STRATEGY = os.getenv("CHUNKING_STRATEGY", "10_pages")  # fixed, page, 10_pages


class ExtractRequest(BaseModel):
    """Request for URL-based extraction"""
    file_url: str
    file_name: Optional[str] = None
    enable_ocr: bool = False
    ocr_backend: str = "tesseract"
    ocr_language: str = "eng"
    enable_chunking: bool = True
    chunk_size: int = 512
    chunk_overlap: int = 50


@app.get("/")
@app.get("/health")
async def health_check():
    """Health check endpoint"""
    return {"status": "healthy", "service": "kreuzberg"}


@app.get("/stats")
async def get_stats():
    """Service statistics"""
    return {
        "service": "kreuzberg",
        "version": "1.0.0",
        "ocr_backend": OCR_BACKEND,
        "max_file_size_mb": MAX_FILE_SIZE_MB,
        "default_chunk_size": CHUNK_SIZE
    }


@app.post("/extract")
async def extract_document(
    file: UploadFile = File(None),
    file_url: str = Form(None),
    enable_ocr: bool = Form(False),
    ocr_backend: str = Form("tesseract"),
    ocr_language: str = Form("eng"),
    enable_chunking: bool = Form(True),
    chunk_size: int = Form(512),
    chunk_overlap: int = Form(50),
    chunking_strategy: str = Form(CHUNKING_STRATEGY)
):
    """
    Extract text from a document
    
    Supports file upload or URL-based extraction.
    """
    start_time = time.time()
    temp_path = None
    
    try:
        # Get file content
        if file:
            # Direct upload
            suffix = Path(file.filename or "doc.pdf").suffix.lower()
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as temp_file:
                content = await file.read()
                if len(content) > MAX_FILE_SIZE_MB * 1024 * 1024:
                    raise HTTPException(status_code=413, detail=f"File too large. Max: {MAX_FILE_SIZE_MB}MB")
                temp_file.write(content)
                temp_path = temp_file.name
            file_name = file.filename
        elif file_url:
            # URL-based extraction
            import httpx
            async with httpx.AsyncClient(timeout=120) as client:
                response = await client.get(file_url)
                response.raise_for_status()
                content = response.content
            
            # Determine file type from URL
            suffix = Path(file_url.split("?")[0]).suffix.lower() or ".pdf"
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as temp_file:
                temp_file.write(content)
                temp_path = temp_file.name
            file_name = file_url.split("/")[-1].split("?")[0]
        else:
            raise HTTPException(status_code=400, detail="Either file or file_url required")
        
        # Extract using Kreuzberg - robust import & discovery strategy
        import kreuzberg
        import inspect

        def safe_get(name, alt=None):
            val = getattr(kreuzberg, name, None)
            if val is None and alt:
                val = getattr(kreuzberg, alt, None)
            return val

        extract_file = safe_get('extract_file')
        ExtractionConfig = safe_get('ExtractionConfig')
        # Check for alternate OCR config names seen in dir()
        OcrConfigClass = safe_get('OcrConfig') or safe_get('ImageOCRConfig') or safe_get('OCRConfig')
        ChunkingConfigClass = safe_get('ChunkingConfig') or safe_get('CHUNKINGConfig')
        PageConfigClass = safe_get('PageConfig') or safe_get('PAGEConfig')
        
        if not extract_file or not ExtractionConfig:
            logger.error(f"❌ Missing critical Kreuzberg components. Found: extract_file={bool(extract_file)}, ExtractionConfig={bool(ExtractionConfig)}")
            raise HTTPException(status_code=500, detail="Kreuzberg service misconfigured: missing core components")

        logger.info(f"📄 Starting extraction for: {file_name} (OCR: {enable_ocr}, Chunking: {enable_chunking}, Strategy: {chunking_strategy})")
        
        # Configure extraction - Constructor-based approach for frozen/immutable types
        # Build kwargs for ExtractionConfig based on runtime signature
        config_params = inspect.signature(ExtractionConfig.__init__).parameters
        extraction_kwargs = {}
        
        def add_param(name, value):
            if name in config_params:
                extraction_kwargs[name] = value
                return True
            return False

        TesseractConfigClass = safe_get('TesseractConfig')
        
        # 1. OCR Configuration
        if enable_ocr:
            add_param('force_ocr', True)
            
            # Try structured approach first
            ocr_config_added = False
            if OcrConfigClass:
                try:
                    ocr_params = inspect.signature(OcrConfigClass.__init__).parameters
                    ocr_kwargs = {}
                    
                    if 'backend' in ocr_params: ocr_kwargs['backend'] = ocr_backend
                    if 'language' in ocr_params: ocr_kwargs['language'] = ocr_language
                    elif 'lang' in ocr_params: ocr_kwargs['lang'] = ocr_language
                    
                    # Add Tesseract specific config if backend is tesseract
                    if ocr_backend == 'tesseract' and TesseractConfigClass:
                        logger.info("⚙️ Configuring Tesseract with custom options")
                        tess_params = inspect.signature(TesseractConfigClass.__init__).parameters
                        tess_kwargs = {
                            'psm': 6,
                            'enable_table_detection': True
                        }
                        
                        # Filter kwargs to only supported ones
                        tess_final_kwargs = {k: v for k, v in tess_kwargs.items() if k in tess_params}
                        
                        # Handle lang/language in TesseractConfig
                        if 'lang' in tess_params: tess_final_kwargs['lang'] = ocr_language
                        elif 'language' in tess_params: tess_final_kwargs['language'] = ocr_language
                        
                        tesseract_config = TesseractConfigClass(**tess_final_kwargs)
                        
                        if 'tesseract_config' in ocr_params:
                            ocr_kwargs['tesseract_config'] = tesseract_config
                        elif 'tesseract' in ocr_params:
                            ocr_kwargs['tesseract'] = tesseract_config
                        
                    ocr_config = OcrConfigClass(**ocr_kwargs)
                    
                    # Add to top level config - but ONLY one of them
                    if 'ocr' in config_params: 
                        add_param('ocr', ocr_config)
                        ocr_config_added = True
                    elif 'ocr_config' in config_params: 
                        add_param('ocr_config', ocr_config)
                        ocr_config_added = True
                    elif 'image_ocr_config' in config_params:
                        add_param('image_ocr_config', ocr_config)
                        ocr_config_added = True
                except Exception as e:
                    logger.warning(f"⚠️ Failed to init structured OcrConfig: {e}. Falling back to simple params.")
            
            # If structured approach failed or skipped, use flattened params
            if not ocr_config_added:
                add_param('ocr_backend', ocr_backend)
                add_param('ocr_language', ocr_language)
            else:
                # IMPORTANT: Some versions of Kreuzberg have a default for 'ocr_backend' 
                # that conflicts with structured config fields. We must explicitly unset it.
                if 'ocr_backend' in config_params:
                    extraction_kwargs['ocr_backend'] = None
                    logger.info("ℹ️ Explicitly setting ocr_backend=None to avoid conflict with nested config")

        # 2. Chunking Configuration
        # For per-page strategies, we disable library chunking and use manual splitting
        use_library_chunking = enable_chunking and chunking_strategy == "fixed"
        
        if use_library_chunking:
            logger.info(f"⚙️ Using Kreuzberg library chunking (strategy: fixed)")
            # 3.22.0 uses top-level chunking params
            add_param('chunk_content', True)
            add_param('max_chars', chunk_size)
            add_param('max_overlap', chunk_overlap)
            
            # Newer versions use nested ChunkingConfig
            if ChunkingConfigClass:
                try:
                    chunk_params = inspect.signature(ChunkingConfigClass.__init__).parameters
                    chunk_kwargs = {}
                    # Parameter names vary between versions
                    if 'chunk_size' in chunk_params: chunk_kwargs['chunk_size'] = chunk_size
                    elif 'max_chars' in chunk_params: chunk_kwargs['max_chars'] = chunk_size
                    
                    if 'chunk_overlap' in chunk_params: chunk_kwargs['chunk_overlap'] = chunk_overlap
                    elif 'max_overlap' in chunk_params: chunk_kwargs['max_overlap'] = chunk_overlap
                    
                    chunk_obj = ChunkingConfigClass(**chunk_kwargs)
                    add_param('chunking', chunk_obj)
                except Exception as e:
                    logger.error(f"❌ Failed to create ChunkingConfig: {e}")
        else:
            logger.info(f"⚙️ Disabling library chunking for per-page strategy: {chunking_strategy}")
            add_param('chunk_content', False)

        # 3. Page Configuration
        if PageConfigClass:
            try:
                page_obj = PageConfigClass(extract_pages=True)
                if not add_param('pages', page_obj):
                    add_param('page_config', page_obj)
            except Exception as e:
                # PageConfig might not be directly supported yet in this version's ExtractionConfig
                logger.warning(f"⚠️ PageConfig could not be added: {e}")

        # 4. Standard Defaults
        add_param('use_cache', True)
        add_param('enable_quality_processing', True)

        # 🚀 Instantiate ExtractionConfig with robust error handling
        try:
            logger.info(f"🚀 Instantiating ExtractionConfig with: {list(extraction_kwargs.keys())}")
            config = ExtractionConfig(**extraction_kwargs)
        except Exception as e:
            if "ValidationError" in str(e) or "incompatible" in str(e):
                logger.warning(f"⚠️ Validation error for ExtractionConfig: {e}. Retrying with flattened params only.")
                # EMERGENCY FALLBACK: Only use most basic params known to be stable
                stable_kwargs = {
                    'force_ocr': enable_ocr,
                    'use_cache': True,
                    'chunk_content': use_library_chunking,
                    'enable_quality_processing': True
                }
                # Add OCR strings if they exist and we are falling back
                if enable_ocr:
                    if 'ocr_backend' in config_params: stable_kwargs['ocr_backend'] = ocr_backend
                    if 'ocr_language' in config_params: stable_kwargs['ocr_language'] = ocr_language
                
                # Filter to only supported keys
                final_fallback = {k: v for k, v in stable_kwargs.items() if k in config_params}
                logger.info(f"🔄 Retrying with stable subset: {list(final_fallback.keys())}")
                config = ExtractionConfig(**final_fallback)
            else:
                # Re-raise if it's not a validation error we recognize
                raise e

        
        # Run extraction with graceful fallback for missing dependencies (like chunking)
        try:
            result = await extract_file(temp_path, config=config)
        except Exception as e:
            error_msg = str(e)
            if "MissingDependencyError" in error_msg and "chunking" in error_msg:
                logger.warning(f"⚠️ Chunking failed due to missing dependency: {e}. Falling back to full text extraction.")
                # Retry with chunking disabled
                # Build a new kwargs without chunking params
                fallback_kwargs = {k: v for k, v in extraction_kwargs.items() 
                                  if k not in ['chunk_content', 'chunking', 'max_chars', 'max_overlap']}
                fallback_config = ExtractionConfig(**fallback_kwargs)
                result = await extract_file(temp_path, config=fallback_config)
            else:
                raise e
        
        extracted_content = result.content or ""
        logger.info(f"✅ Extraction complete: {len(extracted_content)} chars")
        
        tables = []
        # Extract tables if available
        if hasattr(result, 'tables') and result.tables:
            logger.info(f"📊 Tables found: {len(result.tables)}")
            for i, table in enumerate(result.tables):
                tables.append({
                    "table_index": i,
                    "markdown": table.to_markdown() if hasattr(table, 'to_markdown') else str(table),
                    "rows": len(table) if hasattr(table, '__len__') else 0,
                    "columns": getattr(table, 'columns', 0) if hasattr(table, 'columns') else 0,
                    "page_number": getattr(table, 'page_number', None)
                })
        
        # Map native chunks to client response schema
        chunks = []
        
        # Check if Kreuzberg returned chunks
        has_native_chunks = hasattr(result, 'chunks') and result.chunks and len(result.chunks) > 0
        logger.info(f"🔍 Kreuzberg result has native chunks: {has_native_chunks}")
        if has_native_chunks:
            logger.info(f"🔍 Native chunk count: {len(result.chunks)}, type: {type(result.chunks[0])}")
        
        # Fallback: Manual chunking if library doesn't return chunks
        if enable_chunking and not has_native_chunks and extracted_content:
            logger.info(f"📦 Applying manual chunking (strategy: {chunking_strategy})...")
            
            # Get page count using PyPDF2 for accurate PDF page detection
            page_count = 1
            is_pdf = file_name.lower().endswith('.pdf')
            
            if is_pdf and temp_path:
                try:
                    from PyPDF2 import PdfReader
                    with open(temp_path, 'rb') as pdf_file:
                        reader = PdfReader(pdf_file)
                        page_count = len(reader.pages)
                    logger.info(f"📄 PyPDF2 detected {page_count} pages")
                except Exception as e:
                    logger.warning(f"⚠️ PyPDF2 page count failed: {e}, falling back to 1")
                    page_count = 1
            else:
                # Non-PDF: try metadata fallback
                if hasattr(result, 'metadata'):
                    if isinstance(result.metadata, dict):
                        page_count = result.metadata.get('page_count', 1) or 1
                    else:
                        page_count = getattr(result.metadata, 'page_count', 1) or 1
            
            # For per-page strategy, divide content evenly among pages
            if chunking_strategy == "page" and page_count > 1:
                chars_per_page = len(extracted_content) // page_count
                
                for page_idx in range(page_count):
                    start = page_idx * chars_per_page
                    end = start + chars_per_page if page_idx < page_count - 1 else len(extracted_content)
                    page_content = extracted_content[start:end].strip()
                    
                    if page_content:
                        chunks.append({
                            "index": len(chunks),
                            "content": page_content,
                            "char_start": start,
                            "char_end": end,
                            "token_count": len(page_content) // 4,
                            "page_numbers": [page_idx + 1]
                        })
                
                logger.info(f"✅ Per-page chunking: {page_count} pages → {len(chunks)} chunks")
            
            elif chunking_strategy == "10_pages" and page_count > 1:
                import math
                pages_per_bucket = 10
                chars_per_page = len(extracted_content) // page_count
                bucket_count = math.ceil(page_count / pages_per_bucket)
                
                for bucket_idx in range(bucket_count):
                    start_page = bucket_idx * pages_per_bucket
                    end_page = min(start_page + pages_per_bucket, page_count)
                    
                    start = start_page * chars_per_page
                    end = end_page * chars_per_page if bucket_idx < bucket_count - 1 else len(extracted_content)
                    bucket_content = extracted_content[start:end].strip()
                    
                    if bucket_content:
                        chunks.append({
                            "index": len(chunks),
                            "content": bucket_content,
                            "char_start": start,
                            "char_end": end,
                            "token_count": len(bucket_content) // 4,
                            "page_numbers": list(range(start_page + 1, end_page + 1))
                        })
                
                logger.info(f"✅ Per-10-page chunking: {page_count} pages → {len(chunks)} chunks")
            
            elif chunking_strategy in ["page", "10_pages"] and page_count == 1:
                # Single page PDF - one chunk
                content = extracted_content.strip()
                if content:
                    chunks.append({
                        "index": 0,
                        "content": content,
                        "char_start": 0,
                        "char_end": len(content),
                        "token_count": len(content) // 4,
                        "page_numbers": [1]
                    })
                logger.info(f"✅ Single page document: 1 chunk created (strategy: {chunking_strategy})")
            
            else:
                # Fixed-size chunking (fallback or explicitly requested)
                logger.info(f"📦 Using fixed-size chunking (size={chunk_size}, overlap={chunk_overlap})")
                
                content_len = len(extracted_content)
                start = 0
                chunk_idx = 0
                
                while start < content_len:
                    end = min(start + chunk_size, content_len)
                    chunk_content = extracted_content[start:end]
                    
                    chunks.append({
                        "index": chunk_idx,
                        "content": chunk_content,
                        "char_start": start,
                        "char_end": end,
                        "token_count": len(chunk_content) // 4,
                        "page_numbers": [1] if page_count == 1 else []
                    })
                    
                    start = end - chunk_overlap if end < content_len else content_len
                    chunk_idx += 1
            
            logger.info(f"✅ Manual chunking created {len(chunks)} chunks")
        
        elif enable_chunking and has_native_chunks:
            logger.info(f"🧩 {file_name}: {len(result.chunks)} native chunks found (strategy: {chunking_strategy})")
            lib_chunks = []
            for i, chunk in enumerate(result.chunks):
                c_content = ""
                c_metadata = {}
                
                if isinstance(chunk, str):
                    c_content = chunk
                elif isinstance(chunk, dict):
                    c_content = chunk.get("content", "")
                    c_metadata = chunk.get("metadata", {})
                else:
                    c_content = getattr(chunk, "content", "") or getattr(chunk, "text", "")
                    c_metadata = getattr(chunk, "metadata", {})

                def get_m(m, key, default=None):
                    if isinstance(m, dict): return m.get(key, default)
                    return getattr(m, key, default)

                lib_chunks.append({
                    "index": i,
                    "content": c_content,
                    "char_start": get_m(c_metadata, 'char_start', get_m(c_metadata, 'byte_start', 0)),
                    "char_end": get_m(c_metadata, 'char_end', get_m(c_metadata, 'byte_end', 0)),
                    "token_count": get_m(c_metadata, 'token_count', None),
                    "page_numbers": [get_m(c_metadata, 'first_page')] if get_m(c_metadata, 'first_page') else []
                })
            
            # Apply per-page or per-10-pages aggregation if requested
            if chunking_strategy in ["page", "10_pages"]:
                import math
                
                # Group chunks by page number
                chunks_by_page = {}
                unknown_page_chunks = []
                
                for chunk in lib_chunks:
                    page_num = chunk["page_numbers"][0] if chunk["page_numbers"] else None
                    if page_num is not None:
                        if page_num not in chunks_by_page:
                            chunks_by_page[page_num] = []
                        chunks_by_page[page_num].append(chunk)
                    else:
                        unknown_page_chunks.append(chunk)
                
                sorted_pages = sorted(chunks_by_page.keys())
                new_chunks = []
                
                if chunking_strategy == "page":
                    # One chunk per page
                    for page_num in sorted_pages:
                        page_chunks = chunks_by_page[page_num]
                        page_chunks.sort(key=lambda x: x["char_start"])
                        
                        combined_content = "".join([c["content"] for c in page_chunks])
                        new_chunks.append({
                            "index": len(new_chunks),
                            "content": combined_content,
                            "char_start": page_chunks[0]["char_start"],
                            "char_end": page_chunks[-1]["char_end"],
                            "token_count": sum([c["token_count"] or 0 for c in page_chunks]),
                            "page_numbers": [page_num]
                        })
                    logger.info(f"📄 Per-page aggregation: {len(sorted_pages)} pages → {len(new_chunks)} chunks")
                        
                elif chunking_strategy == "10_pages":
                    # One chunk per 10 pages
                    page_buckets = {}
                    for page_num in sorted_pages:
                        bucket_idx = math.floor((page_num - 1) / 10)
                        if bucket_idx not in page_buckets:
                            page_buckets[bucket_idx] = []
                        page_buckets[bucket_idx].extend(chunks_by_page[page_num])
                    
                    for bucket_idx in sorted(page_buckets.keys()):
                        bucket_chunks = page_buckets[bucket_idx]
                        bucket_chunks.sort(key=lambda x: x["char_start"])
                        
                        combined_content = "".join([c["content"] for c in bucket_chunks])
                        bucket_pages = sorted(list(set([c["page_numbers"][0] for c in bucket_chunks if c["page_numbers"]])))
                        
                        new_chunks.append({
                            "index": len(new_chunks),
                            "content": combined_content,
                            "char_start": bucket_chunks[0]["char_start"],
                            "char_end": bucket_chunks[-1]["char_end"],
                            "token_count": sum([c["token_count"] or 0 for c in bucket_chunks]),
                            "page_numbers": bucket_pages
                        })
                    logger.info(f"📄 Per-10-page aggregation: {len(sorted_pages)} pages → {len(new_chunks)} chunks")
                
                # Add unknown page chunks at end
                # FALLBACK: If ALL chunks have no page info, use page_count to split properly
                if len(new_chunks) == 0 and len(unknown_page_chunks) > 0:
                    # Get page count using PyPDF2
                    page_count = 1
                    is_pdf = file_name.lower().endswith('.pdf')
                    
                    if is_pdf and temp_path:
                        try:
                            from PyPDF2 import PdfReader
                            with open(temp_path, 'rb') as pdf_file:
                                reader = PdfReader(pdf_file)
                                page_count = len(reader.pages)
                        except Exception:
                            page_count = 1
                    
                    logger.info(f"⚠️ No page metadata in chunks. Using PyPDF2 page_count={page_count} to split {len(unknown_page_chunks)} chunks")
                    
                    # Combine all content first
                    combined_content = "".join([c["content"] for c in unknown_page_chunks])
                    
                    if page_count > 1:
                        # Split evenly by page count
                        chars_per_page = len(combined_content) // page_count
                        for page_idx in range(page_count):
                            start = page_idx * chars_per_page
                            end = start + chars_per_page if page_idx < page_count - 1 else len(combined_content)
                            page_content = combined_content[start:end].strip()
                            
                            if page_content:
                                new_chunks.append({
                                    "index": len(new_chunks),
                                    "content": page_content,
                                    "char_start": start,
                                    "char_end": end,
                                    "token_count": len(page_content) // 4,
                                    "page_numbers": [page_idx + 1]
                                })
                        logger.info(f"✅ Split into {len(new_chunks)} per-page chunks using metadata")
                    else:
                        # Single page - keep as one chunk
                        new_chunks.append({
                            "index": 0,
                            "content": combined_content,
                            "char_start": 0,
                            "char_end": len(combined_content),
                            "token_count": len(combined_content) // 4,
                            "page_numbers": [1]
                        })
                else:
                    for chunk in unknown_page_chunks:
                        chunk["index"] = len(new_chunks)
                        new_chunks.append(chunk)
                
                chunks = new_chunks
            else:
                # Fixed chunking - use as-is
                chunks = lib_chunks
            
            # Cleanup native chunks logging to be less verbose
            pass
        else:
            logger.info(f"ℹ️ {file_name}: No chunks created (chunking disabled or no content)")
        
        processing_time = (time.time() - start_time) * 1000
        
        return JSONResponse({
            "success": True,
            "content": extracted_content,
            "metadata": {
                "page_count": (result.metadata.get('page_count') if isinstance(result.metadata, dict) else getattr(result.metadata, 'page_count', None)) if hasattr(result, 'metadata') else None,
                "tables_found": len(tables),
                "chunks_created": len(chunks),
                "ocr_used": enable_ocr,
                "processing_time_ms": processing_time,
                "file_name": file_name,
                "file_type": suffix.lstrip(".")
            },
            "tables": tables,
            "chunks": chunks
        })
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Extraction error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        # Clean up temp file
        if temp_path:
            try:
                os.unlink(temp_path)
            except:
                pass



if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8080))
    uvicorn.run(app, host="0.0.0.0", port=port)
