/**
 * AvatarUpload
 * Circular avatar picker with crop modal.
 * Uploads cropped image to IPFS and returns the CID.
 */

import React, { useState, useCallback, useRef } from 'react';
import {
  Box,
  VStack,
  HStack,
  Avatar,
  Button,
  Text,
  Icon,
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  ModalCloseButton,
  Slider,
  SliderTrack,
  SliderFilledTrack,
  SliderThumb,
  useDisclosure,
  useToast,
} from '@chakra-ui/react';
import { commonsDialogProps, commonsPrimaryProps } from '@/components/shared/commonsDialog';
import { EditIcon, CloseIcon } from '@chakra-ui/icons';
import { FiCamera } from 'react-icons/fi';
import Cropper from 'react-easy-crop';
import { useIPFScontext } from '@/context/ipfsContext';
import useIpfsImage from '@/hooks/useIpfsImage';
import {
  validateImageFile,
  MAX_AVATAR_SIZE_BYTES,
  ACCEPTED_IMAGE_INPUT,
} from '@/util/imageUpload';

/**
 * Create a cropped image blob from the source image and crop area.
 * Outputs a square PNG at the given size, suitable for avatar use.
 */
async function getCroppedBlob(imageSrc, pixelCrop, outputSize = 256) {
  if (!imageSrc) throw new Error('Image source is required');
  if (!pixelCrop || pixelCrop.width <= 0 || pixelCrop.height <= 0) {
    throw new Error('Invalid crop area');
  }

  const image = await loadImage(imageSrc);
  const canvas = document.createElement('canvas');
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext('2d');

  ctx.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    outputSize,
    outputSize,
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error('Failed to create image')),
      'image/png',
      0.92,
    );
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.crossOrigin = 'anonymous';
    img.src = src;
  });
}

function AvatarUpload({ avatarCid, localPreview, onUpload, onRemove, isDisabled }) {
  const { addToIpfs } = useIPFScontext();
  const resolvedAvatarSrc = useIpfsImage(localPreview ? null : avatarCid);
  const toast = useToast();
  const fileInputRef = useRef(null);
  const mounted = useRef(true);
  const { isOpen, onOpen, onClose } = useDisclosure();

  const [isUploading, setIsUploading] = useState(false);
  const [rawImage, setRawImage] = useState(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);

  React.useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  React.useEffect(() => () => {
    if (localPreview) URL.revokeObjectURL(localPreview);
  }, [localPreview]);

  const previewSrc = localPreview || resolvedAvatarSrc;
  const hasAvatar = Boolean(localPreview || avatarCid);

  const onFileSelected = useCallback((e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    const check = validateImageFile(file, MAX_AVATAR_SIZE_BYTES);
    if (!check.valid) {
      toast({ title: check.error, status: 'warning', duration: 3000 });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (!mounted.current) return;
      setRawImage(reader.result);
      setCroppedAreaPixels(null);
      setCrop({ x: 0, y: 0 });
      setZoom(1);
      onOpen();
    };
    reader.onerror = () => {
      if (mounted.current) toast({ title: 'We couldn’t read this photo. Try another image.', status: 'error' });
    };
    reader.readAsDataURL(file);
  }, [onOpen, toast]);

  const onCropComplete = useCallback((_, croppedPixels) => {
    setCroppedAreaPixels(croppedPixels);
  }, []);

  const handleCropConfirm = useCallback(async () => {
    if (!rawImage || !croppedAreaPixels || isUploading || isDisabled) return;

    setIsUploading(true);
    try {
      const croppedBlob = await getCroppedBlob(rawImage, croppedAreaPixels, 256);
      if (!mounted.current) return;
      const result = await addToIpfs(croppedBlob);
      if (!mounted.current) return;
      if (!result?.path) throw new Error('Missing photo');
      onUpload(result.path, URL.createObjectURL(croppedBlob));
      setRawImage(null);
      onClose();
      toast({ title: 'Photo ready', description: 'Save changes to update your profile.', status: 'info', duration: 3000 });
    } catch {
      if (mounted.current) toast({ title: 'Photo upload failed', description: 'Try again or choose another image.', status: 'error' });
    } finally {
      if (mounted.current) setIsUploading(false);
    }
  }, [rawImage, croppedAreaPixels, addToIpfs, onUpload, toast, onClose, isUploading, isDisabled]);

  const handleRemove = useCallback((e) => {
    e.stopPropagation();
    onRemove();
  }, [onRemove]);

  return (
    <>
      <VStack spacing={3}>
        <Box as="button" type="button" position="relative" aria-label={hasAvatar ? 'Change profile photo' : 'Upload profile photo'}
          disabled={isDisabled || isUploading} onClick={() => fileInputRef.current?.click()}>
          <Avatar
            size="xl"
            src={previewSrc || undefined}
            bg="purple.500"
            border="3px solid"
            borderColor="purple.400"
          />
          {!isDisabled && (
            <Box
              position="absolute"
              bottom={0}
              right={0}
              bg="purple.500"
              borderRadius="full"
              p={1.5}
              cursor="pointer"
              _hover={{ bg: 'purple.600' }}
              transition="background 0.15s"
            >
              <Icon as={FiCamera} color="white" boxSize={3.5} />
            </Box>
          )}
        </Box>

        <HStack spacing={1} flexWrap="wrap" justify="center" maxW={{ base: '96px', sm: 'none' }}>
          <Button
            size="xs"
            variant="ghost"
            colorScheme="purple"
            leftIcon={<EditIcon boxSize={3} />}
            onClick={() => fileInputRef.current?.click()}
            isDisabled={isDisabled || isUploading}
          >
            {hasAvatar ? 'Change' : 'Upload'}
          </Button>
          {hasAvatar && (
            <Button
              size="xs"
              variant="ghost"
              colorScheme="red"
              leftIcon={<CloseIcon boxSize={2} />}
              onClick={handleRemove}
              isDisabled={isDisabled || isUploading}
            >
              Remove
            </Button>
          )}
        </HStack>
      </VStack>

      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_IMAGE_INPUT}
        style={{ display: 'none' }}
        onChange={onFileSelected}
      />

      {/* Crop Modal */}
      <Modal isOpen={isOpen} onClose={onClose} size="md" isCentered closeOnOverlayClick={!isUploading}
        closeOnEsc={!isUploading} scrollBehavior="inside">
        <ModalOverlay bg="rgba(15,21,40,.42)" />
        <ModalContent {...commonsDialogProps}>
          <ModalHeader>Crop photo</ModalHeader>
          {!isUploading && <ModalCloseButton />}

          <ModalBody>
            <Box position="relative" height="300px" borderRadius="xl" overflow="hidden"
              opacity={isUploading ? 0.5 : 1} pointerEvents={isUploading ? 'none' : 'auto'}>
              {rawImage && (
                <Cropper
                  image={rawImage}
                  crop={crop}
                  zoom={zoom}
                  aspect={1}
                  cropShape="round"
                  showGrid={false}
                  onCropChange={setCrop}
                  onZoomChange={setZoom}
                  onCropComplete={onCropComplete}
                />
              )}
            </Box>

            <VStack spacing={1} mt={4}>
              <Text fontSize="xs" color="var(--commons-muted)">Zoom</Text>
              <Slider
                aria-label="Photo zoom"
                min={1}
                max={3}
                step={0.05}
                value={zoom}
                onChange={setZoom}
                isDisabled={isUploading}
              >
                <SliderTrack bg="#dce0e9">
                  <SliderFilledTrack bg="var(--commons-violet)" />
                </SliderTrack>
                <SliderThumb boxSize={4} />
              </Slider>
            </VStack>
          </ModalBody>

          <ModalFooter>
            <Button variant="ghost" color="var(--commons-muted)" mr={3} onClick={onClose} isDisabled={isUploading}>
              Cancel
            </Button>
            <Button
              {...commonsPrimaryProps}
              onClick={handleCropConfirm}
              isDisabled={isDisabled || !croppedAreaPixels}
              isLoading={isUploading}
              loadingText="Uploading..."
            >
              Use photo
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  );
}

export default AvatarUpload;
