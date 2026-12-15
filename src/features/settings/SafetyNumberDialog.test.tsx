import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { vi as t } from '../../i18n/vi';
import type { KnownIdentity } from '../../lib/e2ee/signal-store';
import { SafetyNumberDialog } from './SafetyNumberDialog';

const getMetaMock = vi.hoisted(() => vi.fn());
const computeSafetyMock = vi.hoisted(() => vi.fn());

vi.mock('../e2ee/useSecretSession', () => ({
  useSecretCrypto: () => ({ store: { getMeta: getMetaMock } }),
}));

vi.mock('../../lib/e2ee/safety-number', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/e2ee/safety-number')>();
  return {
    ...actual,
    computeSafetyNumber: computeSafetyMock,
  };
});

const SAMPLE_DIGITS = '100012000230003400045000560006700078000890009111112222233333';

const sampleDevice = (overrides: Partial<KnownIdentity> = {}): KnownIdentity => ({
  address: 'u-bob.1',
  userId: 'u-bob',
  deviceId: 'dev-1',
  identityKey: 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVowMTIzNDU=',
  verified: false,
  changed: false,
  wasVerified: false,
  needsRebuild: false,
  ...overrides,
});

describe('SafetyNumberDialog (ui_ux_spec.md §3.8, FR-E2EE-005)', () => {
  afterEach(() => {
    getMetaMock.mockReset();
    computeSafetyMock.mockReset();
    vi.restoreAllMocks();
  });

  it('hiển thị thông báo khi chưa có thiết bị peer để so sánh', async () => {
    getMetaMock.mockResolvedValue({ identityKeyPair: { pubKey: new Uint8Array(33).buffer } });

    render(
      <SafetyNumberDialog
        open
        meId="u-alice"
        peerName="Bob"
        devices={[]}
        onVerify={vi.fn(() => Promise.resolve())}
        onClose={vi.fn()}
      />,
    );

    expect(await screen.findByText(t.e2ee.noPeerDevices)).toBeInTheDocument();
  });

  it('hiển thị mã 60 chữ số, hỗ trợ đánh dấu xác minh và sao chép', async () => {
    getMetaMock.mockResolvedValue({ identityKeyPair: { pubKey: new Uint8Array(33).buffer } });
    computeSafetyMock.mockResolvedValue(SAMPLE_DIGITS);
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const onVerify = vi.fn(() => Promise.resolve());

    render(
      <SafetyNumberDialog
        open
        meId="u-alice"
        peerName="Bob"
        devices={[
          sampleDevice({ verified: false }),
          sampleDevice({ address: 'u-bob.2', deviceId: 'dev-2', verified: true }),
        ]}
        onVerify={onVerify}
        onClose={vi.fn()}
      />,
    );

    const blocks = await screen.findAllByTestId('safety-number');
    expect(blocks).toHaveLength(2);
    expect(screen.getByText(t.e2ee.verified)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: t.e2ee.markVerified }));
    await waitFor(() => {
      expect(onVerify).toHaveBeenCalledWith('u-bob.1');
    });

    const copyButtons = screen.getAllByRole('button', { name: t.e2ee.copy });
    const firstCopy = copyButtons[0];
    if (!firstCopy) throw new Error('expected copy button');
    fireEvent.click(firstCopy);
    expect(writeText).toHaveBeenCalledWith(SAMPLE_DIGITS);
  });
});
