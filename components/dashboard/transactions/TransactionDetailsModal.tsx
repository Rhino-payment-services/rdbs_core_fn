"use client"

import { useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { 
  CreditCard, 
  Users, 
  Info, 
  DollarSign, 
  Download, 
  CheckCircle, 
  XCircle, 
  AlertTriangle,
  ShieldAlert,
  Loader2,
} from 'lucide-react'
import { 
  formatAmount, 
  formatDate, 
  getTransactionStatusBadgeConfig,
  isAmbiguousSuspense,
  getTypeDisplay, 
  getChannelDisplay,
  shortenTransactionId
} from '@/lib/utils/transactions'
import toast from 'react-hot-toast'
import { downloadProofOfPayment } from '@/lib/utils/proofOfPaymentPdf'
import { getPartnerRole, getBasicPartnerDisplayLabel, normalizePartyInfoForDisplay, resolvePaymentPartnerLabel } from './partyResolver'
import { usePermissions } from '@/lib/hooks/usePermissions'
import { normalizeFeeBreakdown } from '@/lib/utils/feeBreakdown'

interface TransactionDetailsModalProps {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  transaction: any | null
  transactions?: any[] // For finding original transaction in reversals
  onSelectTransaction?: (transaction: any) => void
  onTransactionUpdated?: (updatedTransaction: any) => void
}

export const TransactionDetailsModal = ({
  isOpen,
  onOpenChange,
  transaction,
  transactions = [],
  onSelectTransaction,
  onTransactionUpdated,
}: TransactionDetailsModalProps) => {
  const { hasRole } = usePermissions()
  const isSuperAdmin = hasRole('SUPER_ADMIN')

  const [showOverrideSection, setShowOverrideSection] = useState(false)
  const [overrideReason, setOverrideReason] = useState('')
  const [overrideProcessing, setOverrideProcessing] = useState(false)
  const [overrideTarget, setOverrideTarget] = useState<'SUCCESS' | 'FAILED'>('SUCCESS')

  const [proofLoading, setProofLoading] = useState(false)

  const handleProofOfPayment = async () => {
    if (!transaction) return
    setProofLoading(true)
    try {
      await downloadProofOfPayment(transaction)
      toast.success('Proof of payment downloaded')
    } catch {
      toast.error('Could not generate proof of payment')
    } finally {
      setProofLoading(false)
    }
  }

  const handleStatusOverride = async () => {
    if (!overrideReason.trim()) {
      toast.error('Please provide a reason for the status override')
      return
    }

    setOverrideProcessing(true)
    try {
      const res = await fetch('/api/transactions/status-override', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transactionId: transaction.id,
          reason: overrideReason.trim(),
          targetStatus: overrideTarget,
        }),
      })
      const data = await res.json()

      if (!res.ok) {
        toast.error(data.error || 'Failed to override status')
        return
      }

      toast.success(`Transaction status overridden to ${overrideTarget}`)
      setShowOverrideSection(false)
      setOverrideReason('')
      setOverrideTarget('SUCCESS')

      if (onTransactionUpdated && data.transaction) {
        onTransactionUpdated({
          ...transaction,
          ...data.transaction,
          status: overrideTarget,
        })
      } else {
        onOpenChange(false)
      }
    } catch {
      toast.error('An unexpected error occurred')
    } finally {
      setOverrideProcessing(false)
    }
  }

  if (!transaction) return null

  const isSuspense = isAmbiguousSuspense(transaction)

  const {
    rukapayFee,
    partnerFee,
    governmentTax,
    totalFee,
    telecomBankCharge,
  } = normalizeFeeBreakdown(transaction)

  // Telecom/MNO share: metadata first; else infer from total when partner fee line is empty.
  const inferredTelecom =
    totalFee > 0 && Math.abs(partnerFee) < 0.01
      ? Number(
          (totalFee - rukapayFee - governmentTax).toFixed(2),
        )
      : 0
  const telecomDisplay =
    Math.abs(telecomBankCharge) >= 0.01
      ? telecomBankCharge
      : inferredTelecom >= 0.01
        ? inferredTelecom
        : 0
  const showTelecomCharge = Math.abs(telecomDisplay) >= 0.01
  const showPartnerFee =
    Math.abs(partnerFee) >= 0.01 &&
    (!showTelecomCharge || Math.abs(partnerFee - telecomDisplay) >= 0.01)
  const partnerRole = getPartnerRole(transaction)
  const senderInfo = transaction.senderInfo
    ? normalizePartyInfoForDisplay(transaction.senderInfo, transaction, 'sender')
    : null
  const receiverInfo = transaction.receiverInfo
    ? normalizePartyInfoForDisplay(transaction.receiverInfo, transaction, 'receiver')
    : null
  const basicPartnerLabel = getBasicPartnerDisplayLabel(transaction)
  const metadata = transaction.metadata || {}
  const bulkQueuePosition =
    metadata.bulkQueuePosition ??
    metadata.queuePosition ??
    metadata.queueIndex ??
    null
  const hasBulkAuditTrail =
    bulkQueuePosition != null ||
    metadata.debitAppliedAt ||
    metadata.debitAmount != null ||
    metadata.walletBalanceBeforeDebit != null ||
    metadata.walletBalanceAfterDebit != null ||
    metadata.refundAppliedAt ||
    metadata.refundAmount != null ||
    metadata.walletBalanceAfterRefund != null

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="!w-[70vw] !max-w-[70vw] max-h-[95vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            Transaction Details
          </DialogTitle>
          <DialogDescription>
            Complete information about this transaction
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Status Banner */}
          <div className={`p-4 rounded-lg border-2 ${
            transaction.status === 'SUCCESS' 
              ? 'bg-green-50 border-green-200' 
              : transaction.status === 'FAILED'
              ? 'bg-red-50 border-red-200'
              : isSuspense
              ? 'bg-amber-50 border-amber-300'
              : transaction.status === 'PENDING' || transaction.status === 'PROCESSING'
              ? 'bg-yellow-50 border-yellow-200'
              : 'bg-gray-50 border-gray-200'
          }`}>
            <div className="flex items-center gap-3">
              {transaction.status === 'SUCCESS' ? (
                <CheckCircle className="h-8 w-8 text-green-600" />
              ) : transaction.status === 'FAILED' ? (
                <XCircle className="h-8 w-8 text-red-600" />
              ) : isSuspense ? (
                <AlertTriangle className="h-8 w-8 text-amber-600" />
              ) : (
                <Info className="h-8 w-8 text-yellow-600" />
              )}
              <div className="flex-1">
                <h3 className={`text-lg font-bold ${
                  transaction.status === 'SUCCESS' 
                    ? 'text-green-900' 
                    : transaction.status === 'FAILED'
                    ? 'text-red-900'
                    : isSuspense
                    ? 'text-amber-900'
                    : 'text-yellow-900'
                }`}>
                  Transaction {transaction.status === 'SUCCESS' ? 'Completed' : transaction.status === 'FAILED' ? 'Failed' : isSuspense ? 'Suspense' : transaction.status}
                </h3>
                <p className={`text-sm ${
                  transaction.status === 'SUCCESS' 
                    ? 'text-green-700' 
                    : transaction.status === 'FAILED'
                    ? 'text-red-700'
                    : isSuspense
                    ? 'text-amber-800'
                    : 'text-yellow-700'
                }`}>
                  {transaction.status === 'SUCCESS' 
                    ? 'This transaction was processed successfully'
                    : transaction.status === 'FAILED'
                    ? 'This transaction could not be completed'
                    : isSuspense
                    ? 'Funds held pending partner verification — do not retry until resolved'
                    : 'This transaction is being processed'
                  }
                </p>
              </div>
              {(() => {
                const statusConfig = getTransactionStatusBadgeConfig(transaction)
                return <Badge className={`${statusConfig.color} border`}>{statusConfig.label}</Badge>
              })()}
            </div>

            {/* Suspense / ambiguous hold reason */}
            {isSuspense && (
              <div className="mt-4 p-3 bg-amber-100 border border-amber-300 rounded">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-5 w-5 text-amber-700 mt-0.5" />
                  <div className="flex-1">
                    <p className="font-semibold text-amber-900 text-sm">Held — verify with partner:</p>
                    <p className="text-amber-900 text-sm mt-1 font-medium">
                      {String(
                        transaction.metadata?.ambiguousReason ||
                          transaction.errorMessage ||
                          transaction.metadata?.externalMessage ||
                          'Partner response timed out. Outcome unknown.',
                      )}
                    </p>
                    <p className="text-amber-800 text-xs mt-1 italic">
                      Wallet debit is held. Confirm with the partner before marking successful or failed.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Failure Reason */}
            {transaction.status === 'FAILED' && (
              <div className="mt-4 p-3 bg-red-100 border border-red-300 rounded">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-5 w-5 text-red-600 mt-0.5" />
                  <div className="flex-1">
                    <p className="font-semibold text-red-900 text-sm">Failure Reason:</p>
                    <p className="text-red-800 text-sm mt-1 font-medium">
                      {transaction.errorMessage || 
                       transaction.metadata?.abcErrorMessage || 
                       transaction.metadata?.abcResponse?.message || 
                       transaction.metadata?.externalMessage || 
                       transaction.failureReason || 
                       transaction.metadata?.failureReason || 
                       transaction.metadata?.errorMessage || 
                       'Transaction failed due to processing error. Please contact support for more details.'}
                    </p>
                    {(() => {
                      const railRaw =
                        resolvePaymentPartnerLabel(transaction) ||
                        String(
                          transaction.metadata?.partnerCode ||
                            transaction.metadata?.externalPartnerCode ||
                            transaction.partnerMapping?.partner?.partnerCode ||
                            '',
                        ).trim()
                      const rail = railRaw ? String(railRaw).trim().toUpperCase() : ''
                      if (
                        !rail ||
                        rail === 'INTERNAL' ||
                        rail === 'PLATFORM REVENUE'
                      ) {
                        return null
                      }
                      return (
                        <p className="text-red-700 text-xs mt-1 italic">
                          Error from {rail} partner
                        </p>
                      )
                    })()}
                  </div>
                </div>
              </div>
            )}

            {/* Super-admin status override */}
            {isSuperAdmin && (transaction.status === 'FAILED' || isSuspense) && (
              <div className="mt-4">
                {!showOverrideSection ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-amber-500 text-amber-700 hover:bg-amber-50 hover:text-amber-800 gap-1.5"
                      onClick={() => {
                        setOverrideTarget('SUCCESS')
                        setShowOverrideSection(true)
                      }}
                    >
                      <ShieldAlert className="h-4 w-4" />
                      Mark as Successful
                    </Button>
                    {isSuspense && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="border-red-400 text-red-700 hover:bg-red-50 hover:text-red-800 gap-1.5"
                        onClick={() => {
                          setOverrideTarget('FAILED')
                          setShowOverrideSection(true)
                        }}
                      >
                        <XCircle className="h-4 w-4" />
                        Mark as Failed (refund)
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className={`p-4 border rounded-lg space-y-3 ${
                    overrideTarget === 'FAILED'
                      ? 'bg-red-50 border-red-300'
                      : 'bg-amber-50 border-amber-300'
                  }`}>
                    <div className="flex items-center gap-2">
                      <ShieldAlert className={`h-5 w-5 ${overrideTarget === 'FAILED' ? 'text-red-600' : 'text-amber-600'}`} />
                      <p className={`font-semibold text-sm ${overrideTarget === 'FAILED' ? 'text-red-900' : 'text-amber-900'}`}>
                        Override Transaction Status → {overrideTarget}
                      </p>
                    </div>
                    <p className={`text-xs ${overrideTarget === 'FAILED' ? 'text-red-800' : 'text-amber-800'}`}>
                      {overrideTarget === 'FAILED' ? (
                        <>
                          This will mark the transaction as <strong>FAILED</strong> and refund the held
                          debit. Only use when you have confirmed the partner did <strong>not</strong> pay.
                        </>
                      ) : (
                        <>
                          This will force-mark the transaction as <strong>SUCCESS</strong>.
                          {isSuspense
                            ? ' The held debit stays applied (no re-debit).'
                            : ' This may re-debit the wallet if it was previously refunded.'}
                          {' '}Only use when you have confirmed with the payment partner that the
                          transaction was actually completed.
                        </>
                      )}
                      {' '}This action is logged and cannot be undone.
                    </p>
                    <Textarea
                      placeholder={
                        overrideTarget === 'FAILED'
                          ? 'Reason (e.g. MTN confirmed failed, ticket INC-1234)'
                          : 'Reason for override (e.g. confirmed successful by MTN ops team, ref: INC-1234)'
                      }
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      className={`text-sm resize-none bg-white focus-visible:ring-amber-400 ${
                        overrideTarget === 'FAILED' ? 'border-red-300' : 'border-amber-300'
                      }`}
                      rows={3}
                    />
                    <div className="flex gap-2 justify-end">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setShowOverrideSection(false)
                          setOverrideReason('')
                          setOverrideTarget('SUCCESS')
                        }}
                        disabled={overrideProcessing}
                      >
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        className={`text-white gap-1.5 ${
                          overrideTarget === 'FAILED'
                            ? 'bg-red-600 hover:bg-red-700'
                            : 'bg-amber-600 hover:bg-amber-700'
                        }`}
                        onClick={handleStatusOverride}
                        disabled={overrideProcessing || !overrideReason.trim()}
                      >
                        {overrideProcessing ? (
                          <><Loader2 className="h-4 w-4 animate-spin" /> Processing…</>
                        ) : (
                          <><CheckCircle className="h-4 w-4" /> Confirm {overrideTarget}</>
                        )}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Override audit trail badge — visible to all when override was applied */}
            {transaction.metadata?.statusOverride && (
              <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded text-xs text-amber-800 space-y-1">
                <p className="font-semibold flex items-center gap-1">
                  <ShieldAlert className="h-3.5 w-3.5" /> Status was manually overridden
                </p>
                <p>By: {transaction.metadata.statusOverride.overriddenBy?.email || 'Admin'}</p>
                <p>At: {formatDate(transaction.metadata.statusOverride.overriddenAt)}</p>
                <p>Reason: {transaction.metadata.statusOverride.reason}</p>
              </div>
            )}
          </div>

          {/* Transaction Information */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-3">
              <h4 className="font-semibold text-gray-900 flex items-center gap-2 border-b pb-2">
                <Info className="h-4 w-4" />
                Basic Information
              </h4>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-600">Transaction ID:</span>
                  <span className="font-mono font-medium text-gray-900 text-xs">
                    {transaction.reference || transaction.id}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Type:</span>
                  <span className="font-medium text-gray-900">{getTypeDisplay(transaction.type, transaction.direction, transaction)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Partner:</span>
                  <span className="font-medium text-gray-900">
                    {basicPartnerLabel}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Channel:</span>
                  <span className="font-medium text-gray-900">
                    {(() => {
                      const channelInfo = getChannelDisplay(transaction.channel, transaction.metadata)
                      const ChannelIcon = channelInfo.icon
                      return (
                        <Badge className={`${channelInfo.bgColor} ${channelInfo.color} border flex items-center gap-1.5 px-2 py-1`}>
                          <ChannelIcon className="h-3.5 w-3.5" />
                          <span className="text-xs font-medium">{channelInfo.label}</span>
                        </Badge>
                      )
                    })()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Date & Time:</span>
                  <span className="font-medium text-gray-900">{formatDate(transaction.createdAt)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Direction:</span>
                  <span className="font-medium text-gray-900">
                    {/* Check both direction field and metadata.direction for QR code payments */}
                    {(transaction.direction === 'DEBIT' && transaction.metadata?.direction !== 'CREDIT') ? '📤 Outgoing' : '📥 Incoming'}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="font-semibold text-gray-900 flex items-center gap-2 border-b pb-2">
                <DollarSign className="h-4 w-4" />
                Amount Breakdown
              </h4>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-600">Transaction Amount:</span>
                  <span className="font-bold text-gray-900">{formatAmount(Number(transaction.amount))}</span>
                </div>
                <div className="flex justify-between border-t pt-2">
                  <span className="text-blue-600">RukaPay Fee:</span>
                  <span className="font-medium text-blue-600">
                    {formatAmount(rukapayFee)}
                  </span>
                </div>
                {showTelecomCharge && (
                  <div className="flex justify-between">
                    <span className="text-violet-600">Telecom / MNO Charge:</span>
                    <span className="font-medium text-violet-600">
                      {formatAmount(telecomDisplay)}
                    </span>
                  </div>
                )}
                {showPartnerFee && (
                  <div className="flex justify-between">
                    <span className="text-orange-600">Partner Fee:</span>
                    <span className="font-medium text-orange-600">
                      {formatAmount(partnerFee)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-red-600">Government Tax:</span>
                  <span className="font-medium text-red-600">
                    {formatAmount(governmentTax)}
                  </span>
                </div>
                <div className="flex justify-between border-t pt-2">
                  <span className="text-yellow-600 font-semibold">Total Fees:</span>
                  <span className="font-bold text-yellow-600">
                    {formatAmount(totalFee)}
                  </span>
                </div>
                <div className="flex justify-between border-t-2 pt-2 mt-2">
                  <span className="text-green-600 font-bold">Net Amount:</span>
                  <span className="font-bold text-green-600 text-lg">
                    {(() => {
                      // Net Amount should show the total amount debited from sender (amount + all fees)
                      // For DEBIT transactions: amount + all fees (total debited)
                      // For CREDIT transactions: netAmount (amount received)
                      if (transaction.direction === 'DEBIT') {
                        const amount = Number(transaction.amount) || 0;

                        if (totalFee > 0) {
                          return formatAmount(amount + totalFee);
                        }

                        if (amount > 0) {
                          const netAmount = Number(transaction.netAmount) || 0;
                          if (netAmount > 0 && amount !== netAmount) {
                            const calculatedFee = amount - netAmount;
                            return formatAmount(amount + calculatedFee);
                          }
                        }

                        return formatAmount(amount);
                      } else {
                        // For collection CREDIT transactions, net should be amount minus charges.
                        const isCollectionCredit =
                          transaction.type === 'MNO_TO_WALLET' ||
                          transaction.type === 'WALLET_TOPUP_PULL' ||
                          String(transaction.metadata?.mode || '').toUpperCase() === 'PARTNER_COLLECT_MNO';
                        if (isCollectionCredit) {
                          const amount = Number(transaction.amount) || 0;
                          const net = Number(transaction.netAmount) || 0;
                          // Trust persisted netAmount when it already reflects deductions; otherwise compute.
                          const effectiveNet = net > 0 && net !== amount ? net : Math.max(0, amount - totalFee);
                          return formatAmount(effectiveNet);
                        }
                        // For other CREDIT transactions, show netAmount (amount received)
                        return formatAmount(Number(transaction.netAmount));
                      }
                    })()}
                  </span>
                </div>
                {/* Balance Information — always show for failed (balance unchanged); otherwise when we have data */}
                {transaction.status === 'FAILED' ||
                 isSuspense ||
                 (transaction.balanceBefore != null && transaction.balanceBefore !== '') ||
                 (transaction.balanceAfter != null && transaction.balanceAfter !== '') ? (
                  <>
                    <div className="flex justify-between border-t pt-2 mt-2">
                      <span className="text-purple-600 font-semibold">Balance Before:</span>
                      <span className="font-bold text-purple-600">
                        {transaction.balanceBefore != null && transaction.balanceBefore !== ''
                          ? formatAmount(Number(transaction.balanceBefore))
                          : transaction.status === 'FAILED'
                            ? '—'
                            : 'N/A'}
                      </span>
                    </div>
                    <div className="flex justify-between border-t pt-2">
                      <span className="text-indigo-600 font-bold">Balance After:</span>
                      <span className="font-bold text-indigo-600 text-lg">
                        {(() => {
                          // For failed transactions, balance did not change — always show same as Balance Before
                          const isFailed = (transaction.status || '').toUpperCase() === 'FAILED'
                          const before = transaction.balanceBefore != null && transaction.balanceBefore !== ''
                            ? Number(transaction.balanceBefore)
                            : null
                          if (isFailed) {
                            if (before != null) return formatAmount(before)
                            return '—'
                          }
                          // Suspense: show actual post-debit balance (funds held)
                          return transaction.balanceAfter != null && transaction.balanceAfter !== ''
                            ? formatAmount(Number(transaction.balanceAfter))
                            : 'N/A'
                        })()}
                      </span>
                    </div>
                    <div className="text-xs text-gray-500 mt-1 italic">
                      {transaction.status === 'FAILED' ? (
                        <span className="text-amber-600 font-medium">No balance change — transaction failed</span>
                      ) : isSuspense ? (
                        <span className="text-amber-700 font-medium">Funds held — debit applied pending partner verification</span>
                      ) : (
                        <>* Balance at the time of this transaction</>
                      )}
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          {/* Sender & Receiver Information */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Sender */}
            <div className="space-y-3 p-4 bg-blue-50 rounded-lg border border-blue-200">
              <h4 className="font-semibold text-blue-900 flex items-center gap-2">
                <Users className="h-4 w-4" />
                {transaction.type === 'REVERSAL' ? 'Reversal Source' : 'Sender'}
              </h4>
              <div className="space-y-2 text-sm">
                {transaction.type === 'REVERSAL' ? (
                  <>
                    <div>
                      <span className="text-orange-600">Source:</span>
                      <p className="font-medium text-orange-900">System Reversal</p>
                    </div>
                    <div>
                      <span className="text-orange-600">Original Transaction:</span>
                      <div className="flex items-center gap-2 mt-1">
                        <p className="font-medium text-orange-900 font-mono text-xs" title={transaction.metadata?.originalTransactionReference || transaction.metadata?.originalTransactionId || 'N/A'}>
                          {shortenTransactionId(
                            transaction.metadata?.originalTransactionReference || 
                            transaction.metadata?.originalTransactionId || 
                            'N/A'
                          )}
                        </p>
                        {transaction.metadata?.originalTransactionId && onSelectTransaction && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-6 text-xs px-2"
                            onClick={() => {
                              const originalTx = transactions.find((tx: any) => tx.id === transaction.metadata.originalTransactionId)
                              if (originalTx) {
                                onSelectTransaction(originalTx)
                              } else {
                                toast.error('Original transaction not found in current page. Please search for it.')
                              }
                            }}
                          >
                            View Original
                          </Button>
                        )}
                      </div>
                    </div>
                    {transaction.metadata?.reversalReason && (
                      <div>
                        <span className="text-orange-600">Reversal Reason:</span>
                        <p className="font-medium text-orange-900">
                          {transaction.metadata.reversalReason.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase())}
                        </p>
                      </div>
                    )}
                    {transaction.metadata?.reversalDetails && (
                      <div>
                        <span className="text-orange-600">Reversal Details:</span>
                        <p className="font-medium text-orange-900 text-xs">{transaction.metadata.reversalDetails}</p>
                      </div>
                    )}
                    {transaction.metadata?.processedByUser && (
                      <div>
                        <span className="text-orange-600">Processed By:</span>
                        <p className="font-medium text-orange-900">
                          {transaction.metadata.processedByUser.name || 'Admin User'}
                        </p>
                        {transaction.metadata.processedByUser.email && (
                          <p className="text-xs text-gray-500 mt-1">
                            {transaction.metadata.processedByUser.email}
                          </p>
                        )}
                      </div>
                    )}
                    <Badge className="bg-orange-600 text-white">Reversal Transaction</Badge>
                  </>
                ) : transaction.type === 'DEPOSIT' && transaction.metadata?.fundedByAdmin ? (
                  <>
                    <div>
                      <span className="text-blue-600">Admin:</span>
                      <p className="font-medium text-blue-900">
                        {transaction.metadata.adminName || 'Admin User'}
                      </p>
                    </div>
                    <div>
                      <span className="text-blue-600">Contact:</span>
                      <p className="font-medium text-blue-900">
                        {transaction.metadata.adminPhone || transaction.metadata.adminEmail || 'N/A'}
                      </p>
                    </div>
                    <Badge className="bg-purple-600 text-white">Admin Funding</Badge>
                  </>
                ) : senderInfo ? (
                  <>
                    <div>
                      <span className="text-blue-600">Name:</span>
                      <p className="font-medium text-blue-900">
                        {senderInfo.name || 'API Partner'}
                      </p>
                    </div>
                    {senderInfo.contact && (
                      <div>
                        <span className="text-blue-600">Contact:</span>
                        <p className="font-medium text-blue-900">
                          {senderInfo.contact}
                        </p>
                      </div>
                    )}
                    {(senderInfo as { institutionLine?: string | null }).institutionLine && (
                      <div>
                        <span className="text-blue-600">SACCO / institution:</span>
                        <p className="font-medium text-blue-900">
                          {(senderInfo as { institutionLine?: string | null }).institutionLine}
                        </p>
                      </div>
                    )}
                    <Badge className="bg-blue-600 text-white">
                      {partnerRole === 'sender' || senderInfo.type === 'PARTNER'
                        ? 'API Partner'
                        : senderInfo.type === 'PARTNER_INSTITUTION'
                          ? 'Partner Institution'
                          : 'RukaPay Subscriber'}
                    </Badge>
                    {transaction.direction === 'DEBIT' && (
                      <Badge className="bg-red-500 text-white ml-1">DEBIT</Badge>
                    )}
                    {transaction.direction !== 'DEBIT' && (
                      <Badge className="bg-green-500 text-white ml-1">CREDIT</Badge>
                    )}
                  </>
                ) : (transaction.type === 'MNO_TO_WALLET' || transaction.type?.includes('MNO_TO_WALLET')) &&
                    (transaction.metadata?.merchantCode || transaction.metadata?.merchantName || transaction.metadata?.isPublicPayment) ? (
                  <>
                    {/* QR Code Payment - customer is the sender (check this FIRST before DEBIT check) */}
                    <div>
                      <span className="text-blue-600">Name:</span>
                      <p className="font-medium text-blue-900">
                        {transaction.metadata?.customerName || 'Customer'}
                      </p>
                    </div>
                    <div>
                      <span className="text-blue-600">Phone Number:</span>
                      <p className="font-medium text-blue-900">
                        {transaction.metadata?.customerPhone || transaction.metadata?.phoneNumber || 'N/A'}
                      </p>
                    </div>
                    <Badge className="bg-blue-600 text-white">Mobile Money</Badge>
                  </>
                ) : transaction.direction === 'DEBIT' ? (
                  <>
                    {transaction.type === 'MERCHANT_TO_WALLET' || transaction.type === 'MERCHANT_TO_INTERNAL_WALLET' ? (
                      <>
                        <div>
                          <span className="text-blue-600">Merchant:</span>
                          <p className="font-medium text-blue-900">
                            {transaction.metadata?.merchantName || 
                             transaction.user?.merchant?.businessTradeName ||
                             transaction.user?.profile?.merchantBusinessTradeName ||
                             transaction.user?.profile?.businessTradeName ||
                             transaction.user?.profile?.merchant_names ||
                             (transaction.user?.merchantCode ? `Merchant (${transaction.user.merchantCode})` : 'Merchant')}
                          </p>
                        </div>
                        {transaction.metadata?.merchantCode && (
                          <div>
                            <span className="text-blue-600">Merchant Code:</span>
                            <p className="font-medium text-blue-900">
                              {transaction.metadata.merchantCode}
                            </p>
                          </div>
                        )}
                        <Badge className="bg-blue-600 text-white">Internal Account</Badge>
                        <Badge className="bg-red-500 text-white ml-1">DEBIT</Badge>
                      </>
                    ) : (
                      <>
                        <div>
                          <span className="text-blue-600">Name:</span>
                          <p className="font-medium text-blue-900">
                            {transaction.user?.profile?.firstName && transaction.user?.profile?.lastName 
                              ? `${transaction.user.profile.firstName} ${transaction.user.profile.lastName}`
                              : 'Unknown User'
                            }
                          </p>
                        </div>
                        <div>
                          <span className="text-blue-600">Contact:</span>
                          <p className="font-medium text-blue-900">
                            {transaction.user?.phone || transaction.user?.email}
                          </p>
                        </div>
                        {transaction.user?.userType === 'SUBSCRIBER' && (
                          <Badge className="bg-blue-600 text-white">RukaPay Subscriber</Badge>
                        )}
                        <Badge className="bg-red-500 text-white ml-1">DEBIT</Badge>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    {transaction.type === 'MERCHANT_TO_WALLET' || transaction.type === 'MERCHANT_TO_INTERNAL_WALLET' ? (
                      <>
                        <div>
                          <span className="text-blue-600">Merchant:</span>
                          <p className="font-medium text-blue-900">
                            {transaction.metadata?.merchantName || transaction.metadata?.counterpartyInfo?.name || 'Merchant'}
                          </p>
                        </div>
                        {transaction.metadata?.merchantCode && (
                          <div>
                            <span className="text-blue-600">Merchant Code:</span>
                            <p className="font-medium text-blue-900">
                              {transaction.metadata.merchantCode}
                            </p>
                          </div>
                        )}
                        <Badge className="bg-blue-600 text-white">Internal Account</Badge>
                        <Badge className="bg-green-500 text-white ml-1">CREDIT</Badge>
                      </>
                    ) : transaction.type === 'MNO_TO_WALLET' || transaction.type?.includes('MNO_TO_WALLET') ? (
                      <>
                        {/* QR Code Payment - customer is the sender (identified by customerPhone + merchantCode + CREDIT direction) */}
                        {/* Also check metadata.direction as fallback for older transactions */}
                        {(transaction.direction === 'CREDIT' || transaction.metadata?.direction === 'CREDIT') && 
                         (transaction.metadata?.customerPhone || transaction.metadata?.phoneNumber) && 
                         (transaction.metadata?.merchantCode || transaction.metadata?.merchantName || transaction.metadata?.isPublicPayment) ? (
                          <>
                            <div>
                              <span className="text-blue-600">Name:</span>
                              <p className="font-medium text-blue-900">
                                {transaction.metadata.customerName || 'Customer'}
                              </p>
                            </div>
                            <div>
                              <span className="text-blue-600">Phone Number:</span>
                              <p className="font-medium text-blue-900">
                                {transaction.metadata.customerPhone || transaction.metadata.phoneNumber}
                              </p>
                            </div>
                            <Badge className="bg-blue-600 text-white">Mobile Money</Badge>
                          </>
                        ) : transaction.metadata?.mnoProvider ? (
                          <>
                            <div>
                              <span className="text-blue-600">Source:</span>
                              <p className="font-medium text-blue-900">
                                {transaction.metadata.mnoProvider} Mobile Money
                              </p>
                            </div>
                            {transaction.metadata.phoneNumber && (
                              <div>
                                <span className="text-blue-600">Phone Number:</span>
                                <p className="font-medium text-blue-900">
                                  {transaction.metadata.phoneNumber}
                                </p>
                              </div>
                            )}
                            <Badge className="bg-blue-600 text-white">
                              {transaction.metadata.mnoProvider} Network
                            </Badge>
                          </>
                        ) : transaction.metadata?.phoneNumber ? (
                          <>
                            <div>
                              <span className="text-blue-600">Name:</span>
                              <p className="font-medium text-blue-900">
                                {transaction.metadata.userName || 'Mobile Money User'}
                              </p>
                            </div>
                            <div>
                              <span className="text-blue-600">Phone Number:</span>
                              <p className="font-medium text-blue-900">
                                {transaction.metadata.phoneNumber}
                              </p>
                            </div>
                            <Badge className="bg-blue-600 text-white">Mobile Money</Badge>
                          </>
                        ) : (
                          <div>
                            <span className="text-blue-600">Source:</span>
                            <p className="font-medium text-blue-900">External Source</p>
                          </div>
                        )}
                      </>
                    ) : transaction.type === 'WALLET_TO_WALLET' || transaction.counterpartyId || transaction.counterpartyUser ? (
                      <>
                        <div>
                          <span className="text-blue-600">Name:</span>
                          <p className="font-medium text-blue-900">
                            {transaction.counterpartyUser?.profile?.firstName && transaction.counterpartyUser?.profile?.lastName
                              ? `${transaction.counterpartyUser.profile.firstName} ${transaction.counterpartyUser.profile.lastName}`
                              : transaction.metadata?.counterpartyInfo?.name || transaction.metadata?.userName || 'RukaPay User'
                            }
                          </p>
                        </div>
                        {transaction.counterpartyUser?.phone && (
                          <div>
                            <span className="text-blue-600">Contact:</span>
                            <p className="font-medium text-blue-900">
                              {transaction.counterpartyUser.phone}
                            </p>
                          </div>
                        )}
                        <Badge className="bg-blue-600 text-white">RukaPay Subscriber</Badge>
                      </>
                    ) : (
                      <>
                        <div>
                          <span className="text-blue-600">Source:</span>
                          <p className="font-medium text-blue-900">
                            {transaction.metadata?.mnoProvider 
                              ? `${transaction.metadata.mnoProvider} Mobile Money`
                              : 'External Source'
                            }
                          </p>
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Receiver */}
            <div className="space-y-3 p-4 bg-green-50 rounded-lg border border-green-200">
              <h4 className="font-semibold text-green-900 flex items-center gap-2">
                <Users className="h-4 w-4" />
                {transaction.type === 'REVERSAL' ? 'Credited To' : 'Receiver'}
              </h4>
              <div className="space-y-2 text-sm">
                {transaction.type === 'REVERSAL' ? (
                  <>
                    <div>
                      <span className="text-green-600">Name:</span>
                      <p className="font-medium text-green-900">
                        {transaction.user?.profile?.firstName && transaction.user?.profile?.lastName 
                          ? `${transaction.user.profile.firstName} ${transaction.user.profile.lastName}`
                          : transaction.user?.phone || transaction.user?.email || 'Wallet Owner'
                        }
                      </p>
                    </div>
                    <div>
                      <span className="text-green-600">Contact:</span>
                      <p className="font-medium text-green-900">
                        {transaction.user?.phone || transaction.user?.email || 'N/A'}
                      </p>
                    </div>
                    <Badge className="bg-green-600 text-white">💰 Credited Back</Badge>
                  </>
                ) : receiverInfo ? (
                  <>
                    <div>
                      <span className="text-green-600">Name:</span>
                      <p className="font-medium text-green-900">
                        {receiverInfo.name || 'API Partner'}
                      </p>
                    </div>
                    {receiverInfo.contact && (
                      <div>
                        <span className="text-green-600">Contact:</span>
                        <p className="font-medium text-green-900">
                          {receiverInfo.contact}
                        </p>
                      </div>
                    )}
                    <Badge className="bg-green-600 text-white">
                      {partnerRole === 'receiver' || receiverInfo.type === 'PARTNER'
                        ? 'API Partner'
                        : receiverInfo.type === 'PARTNER_INSTITUTION'
                          ? 'Partner Institution'
                          : 'RukaPay Subscriber'}
                    </Badge>
                    {transaction.direction === 'DEBIT' ? (
                      <Badge className="bg-red-500 text-white ml-1">DEBIT</Badge>
                    ) : (
                      <Badge className="bg-green-500 text-white ml-1">CREDIT</Badge>
                    )}
                  </>
                ) : (transaction.type === 'MNO_TO_WALLET' || transaction.type?.includes('MNO_TO_WALLET')) &&
                    (transaction.metadata?.merchantCode || transaction.metadata?.merchantName || transaction.metadata?.isPublicPayment) ? (
                  <>
                    {/* QR Code Payment - merchant is the receiver (check this FIRST before DEBIT check) */}
                    <div>
                      <span className="text-green-600">Name:</span>
                      <p className="font-medium text-green-900">
                        {transaction.metadata?.merchantName ||
                         transaction.user?.merchant?.businessTradeName ||
                         transaction.user?.profile?.merchantBusinessTradeName ||
                         transaction.user?.profile?.businessTradeName ||
                         transaction.user?.profile?.merchant_names ||
                         (transaction.user?.merchantCode ? `Merchant (${transaction.user.merchantCode})` : 'Merchant')}
                      </p>
                    </div>
                    {transaction.metadata?.merchantCode && (
                      <div>
                        <span className="text-green-600">Merchant Code:</span>
                        <p className="font-medium text-green-900">
                          {transaction.metadata.merchantCode}
                        </p>
                      </div>
                    )}
                    <Badge className="bg-green-600 text-white">Merchant Account</Badge>
                    <Badge className="bg-green-500 text-white ml-1">CREDIT</Badge>
                  </>
                ) : transaction.direction === 'DEBIT' ? (
                  <>
                    {transaction.type === 'MERCHANT_TO_WALLET' ? (
                      <>
                        <div>
                          <span className="text-green-600">Name:</span>
                          <p className="font-medium text-green-900">
                            {transaction.counterpartyUser?.profile?.firstName && transaction.counterpartyUser?.profile?.lastName
                              ? `${transaction.counterpartyUser.profile.firstName} ${transaction.counterpartyUser.profile.lastName}`
                              : transaction.metadata?.recipientName || transaction.metadata?.userName || 'RukaPay User'
                            }
                          </p>
                        </div>
                        {transaction.counterpartyUser?.phone && (
                          <div>
                            <span className="text-green-600">Contact:</span>
                            <p className="font-medium text-green-900">
                              {transaction.counterpartyUser.phone}
                            </p>
                          </div>
                        )}
                        <Badge className="bg-green-600 text-white">RukaPay Subscriber</Badge>
                      </>
                    ) : transaction.metadata?.counterpartyInfo ? (
                      <>
                        <div>
                          <span className="text-green-600">Name:</span>
                          <p className="font-medium text-green-900">
                            {transaction.metadata.counterpartyInfo.name}
                          </p>
                        </div>
                        <div>
                          <span className="text-green-600">Type:</span>
                          <p className="font-medium text-green-900">
                            {transaction.metadata.counterpartyInfo.type}
                          </p>
                        </div>
                      </>
                    ) : (
                      <>
                        {transaction.metadata?.mnoProvider ? (
                          <>
                            <div>
                              <span className="text-green-600">Name:</span>
                              <p className="font-medium text-green-900">
                                {transaction.metadata.userName || transaction.metadata.recipientName || `${transaction.metadata.mnoProvider} Mobile Money`}
                              </p>
                            </div>
                            {transaction.metadata.phoneNumber && (
                              <div>
                                <span className="text-green-600">Phone Number:</span>
                                <p className="font-medium text-green-900">
                                  {transaction.metadata.phoneNumber}
                                </p>
                              </div>
                            )}
                          </>
                        ) : (
                          <div>
                            <span className="text-green-600">Type:</span>
                            <p className="font-medium text-green-900">External Account</p>
                          </div>
                        )}
                      </>
                    )}
                  </>
                ) : (
                  <>
                    {/* Check for QR Code Payment FIRST (MNO_TO_WALLET CREDIT with merchant indicators) */}
                    {/* Also check metadata.direction as fallback for older transactions */}
                    {(transaction.type === 'MNO_TO_WALLET' || transaction.type?.includes('MNO_TO_WALLET')) &&
                     (transaction.direction === 'CREDIT' || transaction.metadata?.direction === 'CREDIT') &&
                     (transaction.metadata?.merchantCode || transaction.metadata?.merchantName || transaction.metadata?.isPublicPayment) ? (
                      <>
                        {/* QR Code Payment - merchant is the receiver */}
                        <div>
                          <span className="text-green-600">Name:</span>
                          <p className="font-medium text-green-900">
                            {transaction.metadata?.merchantName ||
                             transaction.user?.merchant?.businessTradeName ||
                             transaction.user?.profile?.merchantBusinessTradeName ||
                             transaction.user?.profile?.businessTradeName ||
                             transaction.user?.profile?.merchant_names ||
                             (transaction.user?.merchantCode ? `Merchant (${transaction.user.merchantCode})` : 'Merchant')}
                          </p>
                        </div>
                        {transaction.metadata?.merchantCode && (
                          <div>
                            <span className="text-green-600">Merchant Code:</span>
                            <p className="font-medium text-green-900">
                              {transaction.metadata.merchantCode}
                            </p>
                          </div>
                        )}
                        <Badge className="bg-green-600 text-white">Merchant Account</Badge>
                        <Badge className="bg-green-500 text-white ml-1">CREDIT</Badge>
                      </>
                    ) : transaction.type === 'MERCHANT_TO_WALLET' || transaction.type === 'MERCHANT_TO_INTERNAL_WALLET' ? (
                      <>
                        <div>
                          <span className="text-green-600">Name:</span>
                          <p className="font-medium text-green-900">
                            {transaction.user?.profile?.firstName && transaction.user?.profile?.lastName 
                              ? `${transaction.user.profile.firstName} ${transaction.user.profile.lastName}`
                              : transaction.counterpartyUser?.profile?.firstName && transaction.counterpartyUser?.profile?.lastName
                              ? `${transaction.counterpartyUser.profile.firstName} ${transaction.counterpartyUser.profile.lastName}`
                              : transaction.metadata?.recipientName || 'RukaPay User'
                            }
                          </p>
                        </div>
                        <div>
                          <span className="text-green-600">Contact:</span>
                          <p className="font-medium text-green-900">
                            {transaction.user?.phone || transaction.counterpartyUser?.phone || transaction.metadata?.recipientPhone || 'N/A'}
                          </p>
                        </div>
                        <Badge className="bg-green-600 text-white">RukaPay Subscriber</Badge>
                        <Badge className="bg-green-500 text-white ml-1">CREDIT</Badge>
                      </>
                    ) : (
                      <>
                        <div>
                          <span className="text-green-600">Name:</span>
                          <p className="font-medium text-green-900">
                            {transaction.user?.profile?.firstName && transaction.user?.profile?.lastName 
                              ? `${transaction.user.profile.firstName} ${transaction.user.profile.lastName}`
                              : 'Unknown User'
                            }
                          </p>
                        </div>
                        <div>
                          <span className="text-green-600">Contact:</span>
                          <p className="font-medium text-green-900">
                            {transaction.user?.phone || transaction.user?.email}
                          </p>
                        </div>
                        {transaction.user?.userType === 'SUBSCRIBER' && (
                          <Badge className="bg-green-600 text-white">RukaPay Subscriber</Badge>
                        )}
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Additional Information */}
          {transaction.metadata && Object.keys(transaction.metadata).length > 0 && (
            <div className="space-y-3">
              <h4 className="font-semibold text-gray-900 flex items-center gap-2 border-b pb-2">
                <Info className="h-4 w-4" />
                Additional Information
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(() => {
                  const modeRaw =
                    transaction.metadata?.mode ||
                    transaction.mode ||
                    transaction.metadata?.transactionModeCode ||
                    null
                  if (!modeRaw) return null
                  return (
                  <div className="bg-white p-3 rounded-lg border border-gray-200">
                    <span className="text-xs text-gray-500 block mb-1">Transaction Mode</span>
                    <p className="font-medium text-gray-900">
                      {String(modeRaw).replace(/_/g, ' ')}
                    </p>
                  </div>
                  )
                })()}
                {(transaction.metadata.liquidatedByName ||
                  transaction.metadata.liquidatedByEmail ||
                  transaction.metadata.initiatedBy) && (
                  <div className="bg-indigo-50 p-3 rounded-lg border border-indigo-200 md:col-span-2">
                    <span className="text-xs text-indigo-700 block mb-1">Settled by (finance)</span>
                    <p className="font-medium text-indigo-900">
                      {transaction.metadata.liquidatedByName || 'Finance operator'}
                      {transaction.metadata.liquidatedByEmail
                        ? ` · ${transaction.metadata.liquidatedByEmail}`
                        : ''}
                      {transaction.metadata.liquidatedByRole
                        ? ` · ${transaction.metadata.liquidatedByRole}`
                        : ''}
                    </p>
                  </div>
                )}
                {transaction.metadata.narration && (
                  <div className="bg-white p-3 rounded-lg border border-gray-200">
                    <span className="text-xs text-gray-500 block mb-1">Narration</span>
                    <p className="font-medium text-gray-900">{transaction.metadata.narration}</p>
                  </div>
                )}
                {transaction.metadata.tariffName && (
                  <div className="bg-white p-3 rounded-lg border border-gray-200">
                    <span className="text-xs text-gray-500 block mb-1">Tariff</span>
                    <p className="font-medium text-gray-900">{transaction.metadata.tariffName}</p>
                  </div>
                )}
                {(() => {
                  const walletTypeRaw =
                    transaction.metadata?.walletType ||
                    transaction.metadata?.recipientWalletType ||
                    transaction.wallet?.walletType ||
                    null
                  if (!walletTypeRaw) return null
                  return (
                  <div className="bg-white p-3 rounded-lg border border-gray-200">
                    <span className="text-xs text-gray-500 block mb-1">Wallet Type</span>
                    <p className="font-medium text-gray-900">{String(walletTypeRaw)}</p>
                  </div>
                  )
                })()}
                {transaction.metadata.externalTransactionId && (
                  <div className="bg-white p-3 rounded-lg border border-gray-200">
                    <span className="text-xs text-gray-500 block mb-1">External Transaction ID</span>
                    <p className="font-mono text-xs font-medium text-gray-900">
                      {transaction.metadata.externalTransactionId}
                    </p>
                  </div>
                )}
              </div>

              {/* Bulk Audit Trail */}
              {hasBulkAuditTrail && (
                <div className="mt-4">
                  <h5 className="text-sm font-semibold text-gray-700 mb-2">Bulk Audit Trail</h5>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {bulkQueuePosition != null && (
                      <div className="bg-indigo-50 p-3 rounded-lg border border-indigo-200">
                        <span className="text-xs text-indigo-600 block mb-1">Queue Position</span>
                        <p className="font-semibold text-indigo-900">#{String(bulkQueuePosition)}</p>
                      </div>
                    )}
                    {metadata.debitAppliedAt && (
                      <div className="bg-amber-50 p-3 rounded-lg border border-amber-200">
                        <span className="text-xs text-amber-700 block mb-1">Debit Applied At</span>
                        <p className="font-medium text-amber-900">{formatDate(metadata.debitAppliedAt)}</p>
                      </div>
                    )}
                    {metadata.debitAmount != null && (
                      <div className="bg-amber-50 p-3 rounded-lg border border-amber-200">
                        <span className="text-xs text-amber-700 block mb-1">Debit Amount</span>
                        <p className="font-medium text-amber-900">{formatAmount(Number(metadata.debitAmount))}</p>
                      </div>
                    )}
                    {metadata.walletBalanceBeforeDebit != null && (
                      <div className="bg-amber-50 p-3 rounded-lg border border-amber-200">
                        <span className="text-xs text-amber-700 block mb-1">Wallet Before Debit</span>
                        <p className="font-medium text-amber-900">{formatAmount(Number(metadata.walletBalanceBeforeDebit))}</p>
                      </div>
                    )}
                    {metadata.walletBalanceAfterDebit != null && (
                      <div className="bg-amber-50 p-3 rounded-lg border border-amber-200">
                        <span className="text-xs text-amber-700 block mb-1">Wallet After Debit</span>
                        <p className="font-medium text-amber-900">{formatAmount(Number(metadata.walletBalanceAfterDebit))}</p>
                      </div>
                    )}
                    {metadata.refundAppliedAt && (
                      <div className="bg-green-50 p-3 rounded-lg border border-green-200">
                        <span className="text-xs text-green-700 block mb-1">Refund Applied At</span>
                        <p className="font-medium text-green-900">{formatDate(metadata.refundAppliedAt)}</p>
                      </div>
                    )}
                    {metadata.refundAmount != null && (
                      <div className="bg-green-50 p-3 rounded-lg border border-green-200">
                        <span className="text-xs text-green-700 block mb-1">Refund Amount</span>
                        <p className="font-medium text-green-900">{formatAmount(Number(metadata.refundAmount))}</p>
                      </div>
                    )}
                    {metadata.walletBalanceAfterRefund != null && (
                      <div className="bg-green-50 p-3 rounded-lg border border-green-200">
                        <span className="text-xs text-green-700 block mb-1">Wallet After Refund</span>
                        <p className="font-medium text-green-900">{formatAmount(Number(metadata.walletBalanceAfterRefund))}</p>
                      </div>
                    )}
                    {metadata.refundFailureStage && (
                      <div className="bg-green-50 p-3 rounded-lg border border-green-200 md:col-span-2">
                        <span className="text-xs text-green-700 block mb-1">Refund Failure Stage</span>
                        <p className="font-medium text-green-900">{String(metadata.refundFailureStage)}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Partner Response Details */}
              {transaction.metadata.partnerResponse && (
                <div className="mt-4">
                  <h5 className="text-sm font-semibold text-gray-700 mb-2">Partner Response Details</h5>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {transaction.metadata.partnerResponse.amount && (
                      <div className="bg-blue-50 p-3 rounded-lg border border-blue-200">
                        <span className="text-xs text-blue-600 block mb-1">Amount</span>
                        <p className="font-medium text-blue-900">
                          {formatAmount(Number(transaction.metadata.partnerResponse.amount))}
                        </p>
                      </div>
                    )}
                    {transaction.metadata.partnerResponse.transactionId && (
                      <div className="bg-blue-50 p-3 rounded-lg border border-blue-200">
                        <span className="text-xs text-blue-600 block mb-1">Transaction ID</span>
                        <p className="font-mono text-xs font-medium text-blue-900">
                          {transaction.metadata.partnerResponse.transactionId}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Fee Breakdown Details */}
              {transaction.metadata.feeBreakdown && Object.keys(transaction.metadata.feeBreakdown).length > 0 && (
                <div className="mt-4">
                  <h5 className="text-sm font-semibold text-gray-700 mb-2">Fee Breakdown Details</h5>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    {Object.entries(transaction.metadata.feeBreakdown).map(([key, value]: [string, any]) => (
                      <div key={key} className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                        <span className="text-xs text-gray-500 block mb-1">
                          {key.replace(/([A-Z])/g, ' $1').trim()}
                        </span>
                        <p className="font-medium text-gray-900">
                          {(() => {
                            if (typeof value === 'number') return formatAmount(value)
                            if (typeof value === 'string') return value
                            if (typeof value === 'boolean') return String(value)
                            if (value == null) return '-'
                            try {
                              if (
                                typeof value === 'object' &&
                                value &&
                                typeof (value as any).companyPercentage === 'number' &&
                                typeof (value as any).partnerPercentage === 'number'
                              ) {
                                return `Company: ${(value as any).companyPercentage}% · Partner: ${(value as any).partnerPercentage}%`
                              }
                              return JSON.stringify(value)
                            } catch {
                              return String(value)
                            }
                          })()}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <Button variant="default" onClick={handleProofOfPayment} disabled={proofLoading}>
              {proofLoading ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Download className="h-4 w-4 mr-2" />
              )}
              Proof of payment
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

