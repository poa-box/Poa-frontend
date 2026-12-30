import React from 'react';
import { Box, Icon, Text, CloseButton, VStack } from '@chakra-ui/react';
import { keyframes } from '@emotion/react';
import { useNotificationContext } from '@/context/NotificationContext';
import { FiLoader, FiCheckCircle, FiXCircle } from 'react-icons/fi';

const spin = keyframes`
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
`;

const Notification = () => {
  const { notifications, removeNotification } = useNotificationContext();

  if (!notifications.length) return null;

  return (
    <VStack
      data-testid="notifications-root"
      spacing={3}
      position="fixed"
      bottom="20px"
      right="20px"
      width="300px"
      maxW="calc(100vw - 40px)"
      color="gray.900"
      zIndex="1000"
    >
      {notifications.map(({ id, message, status }) => (
        <Box
          key={id}
          data-testid={`notification-${status}`}
          display="flex"
          alignItems="center"
          bg="white"
          borderWidth="1px"
          borderRadius="md"
          p={3}
          w="100%"
          boxShadow="md"
          borderLeftWidth="5px"
          borderColor={
            status === 'loading'
              ? 'blue.500'
              : status === 'success'
              ? 'green.500'
              : 'red.500'
          }
        >
          <Icon
            as={
              status === 'loading'
                ? FiLoader
                : status === 'success'
                ? FiCheckCircle
                : FiXCircle
            }
            mr={3}
            fontSize="20px"
            color={
              status === 'loading'
                ? 'blue.500'
                : status === 'success'
                ? 'green.500'
                : 'red.500'
            }
            aria-hidden="true"
            sx={{ '@media (prefers-reduced-motion: reduce)': { animation: 'none' } }}
            animation={status === 'loading' ? `${spin} 2s linear infinite` : undefined}
          />
          <Text role={status === 'error' ? 'alert' : 'status'} flex="1" overflowWrap="anywhere">{message}</Text>
          {status === 'error' && (
            <CloseButton aria-label="Dismiss notification" onClick={() => removeNotification(id)} />
          )}
        </Box>
      ))}
    </VStack>
  );
};

export default Notification;
