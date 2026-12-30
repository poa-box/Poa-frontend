import { createContext, useContext, useMemo, useCallback, useRef, useEffect } from 'react';
import { IPFSError, IPFSErrorCode, IPFSOperation } from '@/lib/errors/IPFSError';
import { fetchVerifiedFile } from '@/lib/ipfs/verifiedFileCache';
import {
    MAX_AVATAR_IMAGE_BYTES,
    createObjectUrlRegistry,
    detectImageMimeType,
    BYTES32_RE,
} from '@/lib/ipfs/imageBytes';
import { bytes32ToIpfsCid, ipfsCidToBytes32 } from '@/lib/ipfs/cidBytes32';
import { isValidIpfsCid } from '@/lib/ipfs/integrity';
import { uploadVerified, MAX_DOCUMENT_BYTES } from '@/lib/ipfs/upload';
import { recordOutcome } from '@/lib/ipfs/ipfsMetrics';

const IPFScontext = createContext();

export const useIPFScontext = () => {
    return useContext(IPFScontext);
};

function isZeroHash(hash) {
    return !hash || (typeof hash === 'string' && /^0x0*$/.test(hash));
}

function normalizeToIpfsCid(hash) {
    if (typeof hash !== 'string' || isZeroHash(hash)) return null;
    const cid = BYTES32_RE.test(hash) ? bytes32ToIpfsCid(hash) : hash;
    return isValidIpfsCid(cid) ? cid : null;
}

export const IPFSprovider = ({ children }) => {
    // Per-session caches keyed by CID. IPFS content is immutable by CID, so
    // these are safe to hold for the lifetime of the page — a re-mounted
    // component (org switch, navigation between Home and Dashboard, etc.)
    // gets its image / metadata back synchronously instead of triggering a
    // fresh fetch + Blob construction + new object URL on every mount.
    //
    // We deliberately cache the resolved Promise rather than the value, so
    // that concurrent first-time requests for the same CID share a single
    // in-flight fetch instead of racing to the network N times.
    const jsonPromiseCache = useRef(new Map());
    const imagePromiseCache = useRef(new Map());

    // Object URLs pin their Blob for the lifetime of the document, so the image
    // cache above must not grow without bound. The registry evicts (and revokes)
    // the oldest entry past its cap and revokes everything on unmount.
    //
    // `onEvict` is what keeps the two caches honest: `imagePromiseCache` memoizes
    // the resolved object URL per CID forever, so an eviction that only revoked
    // the URL would leave that promise handing out a dead `blob:` — the avatar
    // would break permanently for the rest of the tab session. Dropping the
    // promise makes the next request re-fetch and mint a fresh URL instead.
    const objectUrlsRef = useRef(null);
    if (objectUrlsRef.current === null) {
        objectUrlsRef.current = createObjectUrlRegistry({
            createObjectUrl: (blob) => URL.createObjectURL(blob),
            revokeObjectUrl: (url) => URL.revokeObjectURL(url),
            onEvict: (cid) => { imagePromiseCache.current.delete(cid); },
        });
    }
    useEffect(() => {
        const registry = objectUrlsRef.current;
        const promises = imagePromiseCache.current;
        return () => {
            // clear() fires onEvict for every entry, which empties the promise
            // cache as a side effect; the explicit clear below covers any entry
            // whose fetch never produced a URL.
            registry.clear();
            promises.clear();
        };
    }, []);

    /**
     * Add content to IPFS
     * @param {string|Buffer} content - Content to add
     * @returns {Promise<Object>} IPFS add result with path property
     * @throws {IPFSError} If add operation fails
     */
    const addToIpfs = useCallback(async (content) => {
        try {
            return await uploadVerified(content);
        } catch (error) {
            throw IPFSError.addFailed(error);
        }
    }, []);

    /**
     * Fetch JSON content from IPFS
     * @param {string} ipfsHash - IPFS CID to fetch
     * @returns {Promise<Object|null>} Parsed JSON content or null for empty hashes
     * @throws {IPFSError} If fetch or parse fails
     */
    const fetchFromIpfs = useCallback(async (ipfsHash) => {
        // Zero/empty hashes are valid - they mean "no content"
        if (isZeroHash(ipfsHash)) {
            return null;
        }

        // Normalize hash to CID format (handles bytes32 -> CID conversion)
        const validHash = normalizeToIpfsCid(ipfsHash);
        if (!validHash) {
            return null;
        }

        const cached = jsonPromiseCache.current.get(validHash);
        if (cached) {
            return cached.then(value => {
                recordOutcome('sessionCache');
                return value;
            });
        }

        const promise = (async () => {
            try {
                return await fetchVerifiedFile(validHash, MAX_DOCUMENT_BYTES, bytes => {
                    const stringData = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
                    try {
                        return JSON.parse(stringData);
                    } catch (parseError) {
                        throw IPFSError.parseFailed(validHash, parseError);
                    }
                });
            } catch (error) {
                if (error instanceof IPFSError) throw error;
                throw IPFSError.fetchFailed(validHash, error);
            }
        })();

        // Cache only on success — a transient network error shouldn't poison
        // future calls for the same CID.
        jsonPromiseCache.current.set(validHash, promise);
        promise.catch(() => jsonPromiseCache.current.delete(validHash));

        return promise;
    }, []);

    /**
     * Fetch image from IPFS and return as blob URL
     * @param {string} ipfsHash - IPFS CID of the image
     * @returns {Promise<string|null>} Blob URL of the image or null for empty hashes
     * @throws {IPFSError} If fetch fails
     */
    const fetchImageFromIpfs = useCallback(async (ipfsHash) => {
        // Zero/empty hashes are valid - they mean "no image"
        if (isZeroHash(ipfsHash)) {
            return null;
        }

        // Normalize hash to CID format (handles bytes32 -> CID conversion)
        const validHash = normalizeToIpfsCid(ipfsHash);
        if (!validHash) {
            return null;
        }

        const cached = imagePromiseCache.current.get(validHash);
        if (cached) {
            return cached.then(value => {
                recordOutcome('sessionCache');
                return value;
            });
        }

        const promise = (async () => {
            try {
                // Avatar CIDs come from on-chain metadata any address can write,
                // so cap the download before buffering and only render bytes that
                // really are one of the formats the upload path accepts. The old
                // code labelled every payload image/png regardless of content.
                return await fetchVerifiedFile(validHash, MAX_AVATAR_IMAGE_BYTES, bytes => {
                    const mimeType = detectImageMimeType(bytes);
                    if (!mimeType) {
                        throw new Error(
                            `IPFS content ${validHash} is not a PNG/JPEG/GIF/WebP image`
                        );
                    }
                    const blob = new Blob([bytes], { type: mimeType });
                    return objectUrlsRef.current.create(validHash, blob);
                });
            } catch (error) {
                if (error instanceof IPFSError) throw error;
                throw new IPFSError(
                    IPFSOperation.FETCH_IMAGE,
                    validHash,
                    error,
                    IPFSErrorCode.FETCH_FAILED
                );
            }
        })();

        imagePromiseCache.current.set(validHash, promise);
        promise.catch(() => {
            imagePromiseCache.current.delete(validHash);
            objectUrlsRef.current.release(validHash);
        });

        return promise;
    }, []);

    /**
     * Safely fetch from IPFS, returning null on error (for backwards compatibility)
     * Use this when you want to handle missing data gracefully
     * @param {string} ipfsHash - IPFS CID to fetch
     * @returns {Promise<Object|null>} Parsed JSON content or null on error
     */
    const safeFetchFromIpfs = useCallback(async (ipfsHash) => {
        try {
            return await fetchFromIpfs(ipfsHash);
        } catch (error) {
            // A caught optional read is recoverable. Passing the exception to
            // console.error makes the Next dev overlay treat it as unhandled.
            console.warn('[IPFS] Optional content unavailable:', error.message);
            return null;
        }
    }, [fetchFromIpfs]);

    /**
     * Safely fetch image from IPFS, returning null on error
     * @param {string} ipfsHash - IPFS CID of the image
     * @returns {Promise<string|null>} Blob URL or null on error
     */
    const safeFetchImageFromIpfs = useCallback(async (ipfsHash) => {
        try {
            return await fetchImageFromIpfs(ipfsHash);
        } catch (error) {
            console.warn('[IPFS] Optional image unavailable:', error.message);
            return null;
        }
    }, [fetchImageFromIpfs]);

    const peekImage = useCallback(hash => objectUrlsRef.current.peek(normalizeToIpfsCid(hash)), []);

    // Memoize context value
    const value = useMemo(() => ({
        // Standard operations (throw on error)
        fetchFromIpfs,
        fetchImageFromIpfs,
        addToIpfs,
        // Safe operations (return null on error - backwards compatible)
        safeFetchFromIpfs,
        safeFetchImageFromIpfs,
        peekImage,
        // Hash format utilities
        isValidIpfsCid,
        normalizeToIpfsCid,      // Auto-detect and convert any format to CID
        bytes32ToIpfsCid,        // Explicit bytes32 -> CID conversion
        ipfsCidToBytes32,        // Explicit CID -> bytes32 conversion
    }), [fetchFromIpfs, fetchImageFromIpfs, addToIpfs, safeFetchFromIpfs, safeFetchImageFromIpfs, peekImage]);

    return (
        <IPFScontext.Provider value={value}>
            {children}
        </IPFScontext.Provider>
    );
};
