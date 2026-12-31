import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Button, Modal, ModalOverlay, ModalContent, ModalHeader, ModalCloseButton, ModalBody, ModalFooter,
} from '@chakra-ui/react';
import { useRouter } from 'next/router';
import {
  useAccount, useSwitchChain, useConfig, getConnectorClient, useEthersSigner, clientToSigner,
} from '@/context/WalletContext';
import { useAuth } from '@/context/authState';
import { useEnrollmentScope } from '@/hooks/useEnrollmentScope';
import { useIPFScontext } from '@/context/ipfsContext';
import { getNetworkByChainId } from '@/config/networks';
import { DeployerProvider, useDeployer, DeployerWizard } from '@/features/deployer';
import { DeploymentPreviewModal } from '@/features/deployer/components/DeploymentPreviewModal';
import { isCancelled } from '@/services/web3/domain/orgLaunchAccount';
import { checkLaunch, loadLaunch, saveLaunch, clearLaunch } from '@/services/web3/domain/orgLaunchReceipt';
import { launchOrganization, launchErrorMessage } from '@/services/web3/domain/launchOrganization';

const idle = { status: 'idle' };
const pending = record => ({ ...record, status: 'pending', message: 'Checking the launch confirmation…' });

function DeployerPageContent() {
  const { chainId: connectedChainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const auth = useAuth();
  const { accountAddress: account, isAuthHydrated } = auth;
  const passkey = auth.isPasskeyUser ? auth.passkeyState : null;
  const signer = useEthersSigner();
  const config = useConfig();
  const { addToIpfs } = useIPFScontext();
  const router = useRouter();
  const { state, actions } = useDeployer();
  const network = getNetworkByChainId(state.selectedChainId);
  const { guard: guardSession, scope } = useEnrollmentScope(auth, [state.selectedChainId, passkey?.accountAddress]);
  const [exit, setExit] = useState(null);
  const [launch, setLaunch] = useState(idle);
  const [preview, setPreview] = useState(null);
  const resolvePreview = useRef(null);
  const working = useRef(false);
  const verifying = useRef(false);
  const receipt = useRef(null);
  const active = useRef(true);
  const current = useRef();
  current.current = { account, state };
  const closePreview = useCallback(confirmed => {
    resolvePreview.current?.(confirmed);
    resolvePreview.current = null;
    setPreview(null);
  }, []);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      resolvePreview.current?.(false);
    };
  }, []);

  const logo = state.organization.logoPreviewUrl;
  useEffect(() => () => {
    if (logo?.startsWith('blob:')) URL.revokeObjectURL(logo);
  }, [logo]);

  useEffect(() => {
    // Prefer a passkey's known home when the founder hasn't chosen a
    // network. Never convert a deposit or override an explicit selection.
    if (passkey && !state.networkChosen && !state.bootstrap?.projects?.length && !state.customFees && !working.current && !Number(state.paymaster?.fundingAmountEth)
      && getNetworkByChainId(passkey.credentialChainId) && passkey.credentialChainId !== state.selectedChainId) {
      actions.suggestChain(passkey.credentialChainId);
    }
  }, [passkey, state.networkChosen, state.bootstrap?.projects?.length, state.customFees, state.selectedChainId, state.paymaster?.fundingAmountEth, actions]);

  useEffect(() => {
    if (!working.current && isAuthHydrated) {
      const saved = loadLaunch(account);
      receipt.current = null;
      setLaunch(saved ? pending(saved) : idle);
    } else if (working.current) {
      closePreview(false);
    }
  }, [account, isAuthHydrated, closePreview, scope]);

  const refresh = useCallback(async record => {
    if (!record?.hash || verifying.current) return;
    verifying.current = true;
    try {
      const result = await checkLaunch(record, receipt.current);
      if (result.status === 'failed') clearLaunch(record);
      if (result.status === 'pending' && !result.txHash && current.current.account === record.deployerAddress) {
        receipt.current = null;
      }
      if (active.current) {
        setLaunch(previous => previous.hash === record.hash ? result : previous);
      }
    } finally {
      verifying.current = false;
    }
  }, []);

  // A receipt and an indexed, usable organization can arrive seconds apart.
  // Bound automatic checks. The explicit Check status action is always read-only.
  const attempts = useRef(0);
  useEffect(() => { attempts.current = 0; }, [launch.hash]);
  useEffect(() => {
    if (launch.status !== 'pending' || attempts.current >= 12) return;
    const timer = setTimeout(() => {
      attempts.current++;
      refresh(launch);
    }, attempts.current === 0 ? 0 : 4000);
    return () => clearTimeout(timer);
  }, [launch, refresh]);

  async function deploy({ deployerUsername } = {}) {
    if (working.current || !['idle', 'failed', 'error'].includes(launch.status)) return;
    if (!isAuthHydrated || !account || !network || (auth.isPasskeyUser && !passkey)) {
      setLaunch({ status: 'error', message: 'Check your account and network before launching.' });
      return;
    }
    const saved = loadLaunch(account);
    if (saved) {
      setLaunch(pending(saved));
      return;
    }
    working.current = true;
    receipt.current = null;
    let submitted;
    const progress = message => setLaunch({ status: 'deploying', message });
    const guard = () => {
      guardSession();
      if (!active.current || current.current.account !== account || current.current.state !== state) {
        throw new Error('Your account or setup changed. Review the details again before launching.');
      }
    };

    async function walletForNetwork(force = false) {
      guard();
      const chainId = network.chainId;
      if (connectedChainId !== chainId && !force) {
        progress(`Switch to ${network.name} in your wallet to continue.`);
        await switchChainAsync({ chainId });
      }
      const wallet = force || connectedChainId !== chainId || !signer
        ? clientToSigner(await getConnectorClient(config, { chainId })) : signer;
      guard();
      if (Number(await wallet.getChainId()) !== chainId || (await wallet.getAddress()).toLowerCase() !== account.toLowerCase()) {
        throw new Error(`Check the selected wallet account and switch to ${network.name} before trying again.`);
      }
      return wallet;
    }

    try {
      receipt.current = await launchOrganization({
        state, network, account, passkey, username: deployerUsername, guard, walletForNetwork,
        upload: addToIpfs, onProgress: progress,
        confirm: data => new Promise(resolve => {
          resolvePreview.current = resolve;
          setPreview(data);
        }),
        onSubmitted: record => {
          submitted = record;
          saveLaunch(record);
          progress('Sent. Waiting for the network to confirm your organization…');
        },
      });
      setLaunch(submitted ? pending(submitted) : idle);
    } catch (error) {
      // After submission a timeout is not evidence of failure. Keep the hash
      // and prevent a second send until there is a verified outcome.
      if (submitted && error?.code === 'TRANSACTION_REPLACED' && error.cancelled
          && error.reason === 'cancelled' && error.receipt?.transactionHash
          && error.receipt.transactionHash === error.replacement?.hash) {
        clearLaunch(submitted);
        submitted = null;
        setLaunch({ status: 'error', message: 'You cancelled this launch in your wallet. Your setup is still here.' });
        return;
      }
      setLaunch(submitted ? pending(submitted) : isCancelled(error) ? idle
        : { status: 'error', message: launchErrorMessage(error, network) });
    } finally {
      working.current = false;
      if (current.current.account !== account) {
        const restored = loadLaunch(current.current.account);
        receipt.current = null;
        setLaunch(restored ? pending(restored) : idle);
      }
    }
  }

  async function enterOrganization() {
    if (launch.status !== 'success') return;
    setLaunch({ ...launch, status: 'transitioning' });
    const { orgName, orgId, chainId } = launch;
    try {
      localStorage.setItem('poa-new-org-deploy', JSON.stringify({ orgName, deployedAt: Date.now() }));
    } catch { /* Only used for the welcome message. */ }
    const query = new URLSearchParams({ org: orgName, orgId, chainId, newOrg: 'true' });
    try {
      if (await router.push(`/dashboard/?${query}`)) {
        clearLaunch(launch);
        return;
      }
    } catch { /* Keep the verified destination available on navigation failure. */ }
    setLaunch(launch);
  }

  const requestExit = href => state.ui.selectedTemplate ? setExit(href) : router.push(href);
  const canResume = launch.status === 'pending' && loadLaunch(account)?.hash === launch.hash;
  return (
    <>
      <DeployerWizard
        onExit={requestExit} onAccount={() => requestExit('/account')}
        isAuthHydrated={isAuthHydrated} deployerAddress={isAuthHydrated ? account : undefined}
        onDeployStart={deploy} onDeploySuccess={enterOrganization} onCheckStatus={() => refresh(launch)}
        onLeavePending={canResume ? () => router.push('/') : undefined}
        deploymentStatus={launch.status} deploymentResult={launch} launchMessage={launch.message} />
      <DeploymentPreviewModal data={preview} onConfirm={() => closePreview(preview.feeMode)} onCancel={() => closePreview(false)} />
      <Modal isOpen={!!exit} onClose={() => setExit(null)} isCentered>
        <ModalOverlay />
        <ModalContent mx={4} bg="#fffdf4" color="#171721" border="1.5px solid" rounded="2xl">
          <ModalHeader fontFamily="'Bricolage Grotesque', sans-serif" fontSize="2xl">Leave without saving?</ModalHeader>
          <ModalCloseButton />
          <ModalBody>Leaving this page discards your draft, including any changes to roles and voting.</ModalBody>
          <ModalFooter gap={3} flexWrap="wrap">
            <Button variant="ghost" onClick={() => setExit(null)} autoFocus>Keep configuring</Button>
            <Button colorScheme="red" rounded="full" onClick={() => router.push(exit)}>Leave and discard</Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  );
}

export default function CreatePage() {
  return <DeployerProvider><DeployerPageContent /></DeployerProvider>;
}
