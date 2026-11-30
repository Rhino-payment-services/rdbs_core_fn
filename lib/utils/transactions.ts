import { 
  Smartphone,
  Phone,
  Code,
  Building2,
  Store,
  Users,
  School,
  CreditCard,
  Watch
} from 'lucide-react'
import {
  resolveMerchantBusinessName,
  shouldUseMerchantPartyLabel,
} from '@/lib/utils/transactionPartyClassification'

/**
 * Shorten long transaction IDs for display
 */
export const shortenTransactionId = (id: string): string => {
  if (!id) return 'N/A';

  // Short loan / collection refs are already human-readable (LN-YYYYMMDD-NNNNNN).
  if (/^(LN|COL|RP)-\d{8}-\d{4,}/.test(id)) {
    return id.replace(/-E$/, '');
  }

  // If ID contains WALLET_INIT with UUID, shorten it
  if (id.includes('WALLET_INIT_')) {
    const parts = id.split('_');
    // Return: WALLET_INIT_[last 6 digits]
    const timestamp = parts[parts.length - 1];
    return `WALLET_INIT_${timestamp.slice(-6)}`;
  }
  
  // If ID starts with REV- (reversal transaction), shorten it
  if (id.startsWith('REV-')) {
    const parts = id.split('-');
    if (parts.length >= 3) {
      // Format: REV-TXN672778856-1764600481633
      // Return: REV-TXN672778856-[last 6 digits of timestamp]
      const originalTxn = parts[1]; // TXN672778856
      const timestamp = parts[2]; // 1764600481633
      return `REV-${originalTxn}-${timestamp.slice(-6)}`;
    }
  }
  
  // If ID contains ADMIN_FUND (admin fund transaction), shorten it
  if (id.includes('ADMIN_FUND_')) {
    const parts = id.split('_');
    if (parts.length >= 3) {
      // Format: ADMIN_FUND_1764600481633
      // Return: ADMIN_FUND_[last 6 digits]
      const timestamp = parts[parts.length - 1];
      return `ADMIN_FUND_${timestamp.slice(-6)}`;
    }
  }
  
  // If ID contains FUND- (other fund transaction formats), shorten it
  if (id.includes('FUND-') || id.includes('ADMIN-FUND')) {
    const parts = id.split('-');
    if (parts.length >= 2) {
      // Show prefix and last 8 characters
      const prefix = parts[0];
      const lastPart = parts[parts.length - 1];
      return `${prefix}-${lastPart.slice(-8)}`;
    }
  }
  
  // If ID is very long (>30 chars), shorten it
  if (id.length > 30) {
    // Show first 15 and last 8 characters
    return `${id.substring(0, 15)}...${id.slice(-8)}`;
  }
  
  return id;
};

/**
 * Format amount as currency. Shows 1–2 decimal places when the value is fractional.
 */
export const formatAmount = (amount: number) => {
  const n = Number(amount)
  const hasFraction = Number.isFinite(n) && Math.abs(n % 1) > 1e-9
  return new Intl.NumberFormat('en-UG', {
    style: 'currency',
    currency: 'UGX',
    minimumFractionDigits: hasFraction ? 1 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(n)
}

/**
 * Format UGX using compact suffixes (K, M, B, T).
 * Example: 1233900000 -> "UGX 1.2B"
 */
export const formatCompactUgx = (amount: number) => {
  const value = Number(amount || 0)
  const abs = Math.abs(value)

  const withSuffix = (divisor: number, suffix: 'K' | 'M' | 'B' | 'T') => {
    const compact = value / divisor
    const formatted = Number(compact.toFixed(1)).toString()
    return `UGX ${formatted}${suffix}`
  }

  if (abs >= 1_000_000_000_000) return withSuffix(1_000_000_000_000, 'T')
  if (abs >= 1_000_000_000) return withSuffix(1_000_000_000, 'B')
  if (abs >= 1_000_000) return withSuffix(1_000_000, 'M')
  if (abs >= 1_000) return withSuffix(1_000, 'K')

  return `UGX ${value.toLocaleString()}`
}

/**
 * Format date string
 */
export const formatDate = (dateString: string) => {
  // Pin to Uganda time (EAT, UTC+3) so the ledger shows the same instant regardless of
  // the viewer's machine timezone, and stays consistent with the Excel export which also
  // formats in Africa/Kampala.
  return new Date(dateString).toLocaleString('en-UG', {
    timeZone: 'Africa/Kampala',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

/**
 * Get status badge config (returns config object, not JSX)
 */
export const getStatusBadgeConfig = (status: string) => {
  const statusConfig = {
    SUCCESS: { color: 'bg-green-100 text-green-800 border-green-200', label: 'Completed' },
    COMPLETED: { color: 'bg-green-100 text-green-800 border-green-200', label: 'Completed' },
    PENDING: { color: 'bg-yellow-100 text-yellow-800 border-yellow-200', label: 'Pending' },
    PROCESSING: { color: 'bg-blue-100 text-blue-800 border-blue-200', label: 'Processing' },
    FAILED: { color: 'bg-red-100 text-red-800 border-red-200', label: 'Failed' },
    CANCELLED: { color: 'bg-gray-100 text-gray-800 border-gray-200', label: 'Cancelled' },
    REVERSED: { color: 'bg-orange-100 text-orange-800 border-orange-200', label: 'Reversed' }
  }
  return statusConfig[status as keyof typeof statusConfig] || { color: 'bg-gray-100 text-gray-800 border-gray-200', label: status || 'Unknown' }
}

/** PROCESSING + AMBIGUOUS metadata = funds held pending partner verification */
export const isAmbiguousSuspense = (transaction: {
  status?: string | null
  metadata?: Record<string, unknown> | null
} | null | undefined): boolean => {
  if (!transaction || transaction.status !== 'PROCESSING') return false
  const meta = transaction.metadata || {}
  return meta.outcomeClass === 'AMBIGUOUS' || !!meta.ambiguousAt
}

export const getTransactionStatusBadgeConfig = (transaction: {
  status?: string | null
  metadata?: Record<string, unknown> | null
} | null | undefined) => {
  if (isAmbiguousSuspense(transaction)) {
    return {
      color: 'bg-amber-100 text-amber-900 border-amber-300',
      label: 'Suspense',
    }
  }
  return getStatusBadgeConfig(transaction?.status || '')
}

/**
 * Resolve the correct merchant name for a user, preferring the wallet's merchant
 * (accurate when a user owns multiple businesses) over the first entry in user.merchants.
 */
const resolveMerchantName = (user: any, wallet?: any, metadata?: any) => {
  if (wallet?.merchant?.businessTradeName) return wallet.merchant.businessTradeName;
  if (metadata?.merchantCode && user?.merchants?.length) {
    const match = user.merchants.find((m: any) => m.merchantCode === metadata.merchantCode);
    if (match?.businessTradeName) return match.businessTradeName;
  }
  return user?.merchants?.[0]?.businessTradeName || user?.merchant?.businessTradeName;
}

export type TransactionDisplayContext = {
  type?: string | null
  direction?: string | null
  channel?: string | null
  bulkTransactionId?: string | null
  metadata?: Record<string, unknown> | null
  wallet?: { walletType?: string | null; merchant?: { businessTradeName?: string | null } | null } | null
}

/**
 * Get display name - shows merchant business name for merchants, user name for individuals.
 * Pass wallet (4th) and optional transaction context (5th) so P2P/MNO are not labeled as a merchant.
 */
export const getDisplayName = (
  user: any,
  metadata?: any,
  counterpartyUser?: any,
  wallet?: any,
  txContext?: TransactionDisplayContext | null,
  partySide: 'sender' | 'receiver' = 'sender',
) => {
  const txForLabel = {
    type: txContext?.type,
    direction: txContext?.direction,
    channel: txContext?.channel,
    bulkTransactionId: txContext?.bulkTransactionId,
    metadata: txContext?.metadata ?? metadata,
    wallet: txContext?.wallet ?? wallet,
    user,
  }

  const isMerchant = shouldUseMerchantPartyLabel(txForLabel, partySide)

  if (isMerchant) {
    return (
           resolveMerchantBusinessName({ user, wallet, metadata }) ||
           metadata?.merchantName ||
           metadata?.senderName ||
           resolveMerchantName(user, wallet, metadata) ||
           user?.wallet?.merchant?.businessTradeName ||
           user?.profile?.merchantBusinessTradeName ||
           user?.profile?.businessTradeName ||
           user?.profile?.merchant_names ||
           (user?.merchantCode || metadata?.merchantCode
             ? `Merchant (${user?.merchantCode || metadata?.merchantCode})`
             : 'Merchant'))
  } else {
    if (counterpartyUser?.profile?.firstName && counterpartyUser?.profile?.lastName) {
      return `${counterpartyUser.profile.firstName} ${counterpartyUser.profile.lastName}`
    }
    if (user?.profile?.firstName && user?.profile?.lastName) {
      return `${user.profile.firstName} ${user.profile.lastName}`
    }
    if (metadata?.recipientName) {
      return metadata.recipientName
    }
    return user?.phone || user?.email || counterpartyUser?.phone || counterpartyUser?.email || 'RukaPay User'
  }
}

/**
 * Get contact info
 */
export const getContactInfo = (user: any, metadata?: any, counterpartyUser?: any) => {
  return counterpartyUser?.phone || metadata?.recipientPhone || user?.phone || user?.email || 'N/A'
}

/**
 * Get transaction type display name
 * Pass optional transaction (or metadata + reference) to detect sweep/liquidation
 */
/** Platform revenue wallet settlement (finance settle / partner offset). */
export const isPlatformRevenueLiquidationTx = (
  transactionOrMeta?: { metadata?: any; reference?: string } | null,
): boolean => {
  const meta = transactionOrMeta?.metadata ?? transactionOrMeta
  const withdrawalType = String((meta as any)?.withdrawalType || '')
  if (
    withdrawalType === 'PLATFORM_REVENUE_LIQUIDATION' ||
    withdrawalType === 'PLATFORM_REVENUE_LIQUIDATION_RECORD'
  ) {
    return true
  }
  const reference =
    transactionOrMeta && 'reference' in transactionOrMeta
      ? transactionOrMeta.reference
      : (meta as any)?.reference
  return !!reference && /^(PREV_OFFSET_|PREV_REV_|PREV_MNO_|MANUAL_PREV_)/.test(String(reference))
}

/** RukaSente clawback: original loan credit reversed, funds returned to partner escrow. */
export const isLoanDisbursementReversal = (
  type?: string | null,
  metadata?: { loanReversal?: boolean; rukasenteLoan?: boolean; loanOperation?: string } | null,
): boolean => {
  if (metadata?.loanReversal === true) return true
  return (
    String(type || '').toUpperCase() === 'REVERSAL' &&
    metadata?.rukasenteLoan === true &&
    String(metadata?.loanOperation || '').toLowerCase().includes('reversal')
  )
}

export const getTypeDisplay = (
  type: string,
  direction?: string,
  transactionOrMeta?: { metadata?: any; reference?: string } | null
) => {
  const meta = transactionOrMeta?.metadata ?? transactionOrMeta
  const reference = transactionOrMeta && 'reference' in transactionOrMeta ? transactionOrMeta.reference : (meta as any)?.reference
  if (isPlatformRevenueLiquidationTx(transactionOrMeta)) {
    return 'Platform revenue settlement'
  }
  const isSweep =
    type === 'WALLET_TO_WALLET' &&
    (meta?.sweepToDisbursement || meta?.sweepFromCollection || (reference && String(reference).startsWith('SWEEP_')))
  if (isSweep) return 'Liquidate'

  if (isLoanDisbursementReversal(type, meta)) {
    const reason = String(meta?.reversalReason || '').trim()
    return reason ? `Loan reversal · ${reason}` : 'Loan reversal'
  }

  if (type === 'BILL_PAYMENT') {
    const util = meta?.utilityProvider
    const pt = meta?.payment_type
    if (pt === 'airtime' || util === 'AIRTIME') return 'Airtime (bill)'
    if (pt === 'mobile_data' || util === 'DATA_BUNDLES') return 'Mobile data (bill)'
  }

  // Special handling for MERCHANT_TO_WALLET based on direction
  if ((type === 'MERCHANT_TO_WALLET' || type === 'MERCHANT_TO_INTERNAL_WALLET') && direction === 'DEBIT') {
    return 'Sent from Merchant'
  }

  const typeMap = {
    // P2P and Internal Transfers
    WALLET_TO_WALLET: 'P2P Transfer',
    
    // Mobile Money Transactions
    WALLET_TO_MNO: 'Send to Mobile Money',
    MNO_TO_WALLET: 'Receive from Mobile Money',
    WALLET_TOPUP_PULL: 'Mobile Money Top-up',
    
    // Merchant Transactions
    WALLET_TO_MERCHANT: 'Pay Merchant',
    WALLET_TO_INTERNAL_MERCHANT: 'Pay Merchant', // Legacy naming
    WALLET_TO_EXTERNAL_MERCHANT: 'Pay External Merchant',
    MERCHANT_TO_WALLET: 'Receive from Merchant',
    MERCHANT_TO_INTERNAL_WALLET: 'Receive from Merchant', // Legacy naming
    MERCHANT_WITHDRAWAL: 'Merchant Withdrawal',
    
    // Bank Transactions
    WALLET_TO_BANK: 'Bank Transfer',
    BANK_TO_WALLET: 'Receive from Bank',
    
    // Card Transactions
    CARD_TO_WALLET: 'Card Top-up',
    
    // Utility and Bill Payments
    WALLET_TO_UTILITY: 'Utility Payment',
    BILL_PAYMENT: 'Bill Payment',
    SCHOOL_FEES: 'School Fees',
    WALLET_TO_PARTNER_INSTITUTION: 'Wallet to SACCO',
    PARTNER_INSTITUTION_TO_WALLET: 'SACCO to Wallet',
    // Platform revenue settlements also use LIQUIDATION; getTypeDisplay checks
    // isPlatformRevenueLiquidationTx() first and returns "Platform revenue settlement".
    LIQUIDATION: 'Liquidation',
    MERCHANT_SELF_LIQUIDATION: 'Merchant Self Liquidation',
    
    // Wallet Operations
    DEPOSIT: 'Wallet Deposit',
    WITHDRAWAL: 'Wallet Withdrawal',
    LOAN_DISBURSEMENT: 'Loan Disbursement',
    LOAN_REPAYMENT: 'Loan Collection',
    WALLET_CREATION: 'Wallet Created',
    WALLET_INIT: 'Wallet Initialized',
    
    // System Transactions
    REVERSAL: 'Transaction Reversal',
    REFUND: 'Refund',
    FEE_CHARGE: 'Fee Charge',
    CUSTOM: 'Custom Transaction'
  }
  const mapped = typeMap[type as keyof typeof typeMap]
  if (mapped) return mapped

  // Final fallback: humanize unknown enum-like names.
  return String(type || 'Unknown')
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

/**
 * Get channel display information
 */
export const getChannelDisplay = (channel: string | null | undefined, metadata?: any) => {
  const channelValue = channel || metadata?.channel || 'APP'
  const channelUpper = channelValue.toUpperCase()
  
  // Map WEB to MERCHANT_PORTAL since they are the same thing
  const normalizedChannel = channelUpper === 'WEB' ? 'MERCHANT_PORTAL' : channelUpper
  
  const channelMap: Record<string, { label: string; icon: any; color: string; bgColor: string }> = {
    APP: {
      label: 'Mobile App',
      icon: Smartphone,
      color: 'text-blue-600',
      bgColor: 'bg-blue-50 border-blue-200'
    },
    USSD: {
      label: 'USSD',
      icon: Phone,
      color: 'text-green-600',
      bgColor: 'bg-green-50 border-green-200'
    },
    API: {
      label: 'API',
      icon: Code,
      color: 'text-gray-600',
      bgColor: 'bg-gray-50 border-gray-200'
    },
    BACKOFFICE: {
      label: 'Back Office',
      icon: Building2,
      color: 'text-indigo-600',
      bgColor: 'bg-indigo-50 border-indigo-200'
    },
    MERCHANT_PORTAL: {
      label: 'Merchant Portal',
      icon: Store,
      color: 'text-orange-600',
      bgColor: 'bg-orange-50 border-orange-200'
    },
    AGENT_PORTAL: {
      label: 'Agent Portal',
      icon: Users,
      color: 'text-teal-600',
      bgColor: 'bg-teal-50 border-teal-200'
    },
    PARTNER_PORTAL: {
      label: 'Partner Portal',
      icon: Users,
      color: 'text-pink-600',
      bgColor: 'bg-pink-50 border-pink-200'
    },
    SHULE: {
      label: 'Rukapay Shule',
      icon: School,
      color: 'text-emerald-700',
      bgColor: 'bg-emerald-50 border-emerald-200'
    },
    CARD: {
      label: 'Card Payment',
      icon: CreditCard,
      color: 'text-violet-600',
      bgColor: 'bg-violet-50 border-violet-200'
    },
    WRISTBAND: {
      label: 'Wristband',
      icon: Watch,
      color: 'text-sky-700',
      bgColor: 'bg-sky-50 border-sky-200'
    },
    POS: {
      label: 'POS Terminal',
      icon: Store,
      color: 'text-amber-600',
      bgColor: 'bg-amber-50 border-amber-200'
    },
  }
  
  // Find exact match or pattern match
  let matchedChannel = channelMap[normalizedChannel]
  
  if (!matchedChannel) {
    // Pattern matching for variations
    if (normalizedChannel.includes('APP') || normalizedChannel.includes('MOBILE')) {
      matchedChannel = channelMap.APP
    } else if (normalizedChannel.includes('USSD')) {
      matchedChannel = channelMap.USSD
    } else if (normalizedChannel.includes('WEB') || normalizedChannel.includes('BROWSER')) {
      matchedChannel = channelMap.MERCHANT_PORTAL // Map WEB to MERCHANT_PORTAL
    } else if (normalizedChannel.includes('API')) {
      matchedChannel = channelMap.API
    } else if (normalizedChannel.includes('BACKOFFICE') || normalizedChannel.includes('ADMIN')) {
      matchedChannel = channelMap.BACKOFFICE
    } else if (normalizedChannel.includes('MERCHANT')) {
      matchedChannel = channelMap.MERCHANT_PORTAL
    } else if (normalizedChannel.includes('AGENT')) {
      matchedChannel = channelMap.AGENT_PORTAL
    } else if (normalizedChannel.includes('PARTNER')) {
      matchedChannel = channelMap.PARTNER_PORTAL
    } else if (normalizedChannel.includes('WRISTBAND')) {
      matchedChannel = channelMap.WRISTBAND
    } else if (normalizedChannel.includes('CARD') || normalizedChannel.includes('NFC')) {
      matchedChannel = channelMap.CARD
    } else if (normalizedChannel.includes('POS')) {
      matchedChannel = channelMap.POS
    } else {
      // Default to APP
      matchedChannel = channelMap.APP
    }
  }
  
  return matchedChannel
}

