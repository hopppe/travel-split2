//
//  SharedComponents.swift
//  EquiSplit
//
//  Created by Ethan Hoppe on 3/5/25.
//

import SwiftUI

// MARK: - Currency Formatter

struct CurrencyText: View {
    let amount: Double
    let symbol: String
    let color: Color
    let font: Font
    var showBaseConversion: Bool = false
    var expenseCurrency: String? = nil
    var baseCurrency: String? = nil
    var baseSymbol: String? = nil
    var savedConvertedAmount: Double? = nil // NEW: Use saved converted amount instead of recalculating

    init(
        amount: Double,
        symbol: String = "$",
        color: Color = .primary,
        font: Font = .body,
        showBaseConversion: Bool = false,
        expenseCurrency: String? = nil,
        baseCurrency: String? = nil,
        baseSymbol: String? = nil,
        savedConvertedAmount: Double? = nil
    ) {
        self.amount = amount
        self.symbol = symbol
        self.color = color
        self.font = font
        self.showBaseConversion = showBaseConversion
        self.expenseCurrency = expenseCurrency
        self.baseCurrency = baseCurrency
        self.baseSymbol = baseSymbol
        self.savedConvertedAmount = savedConvertedAmount
    }

    var body: some View {
        Group {
            if showBaseConversion && expenseCurrency != nil && baseCurrency != nil && baseSymbol != nil && expenseCurrency != baseCurrency {
                // Show original amount and conversion
                // Use saved converted amount if available, otherwise calculate (fallback for old expenses)
                let convertedAmount = savedConvertedAmount ?? CurrencyConverterService.shared.convert(
                    amount: amount,
                    from: expenseCurrency!,
                    to: baseCurrency!
                )

                VStack(alignment: .trailing, spacing: 2) {
                    Text("\(symbol)\(String(format: "%.2f", amount))")
                        .foregroundColor(color)
                        .font(font)

                    Text("(\(baseSymbol!)\(String(format: "%.2f", convertedAmount)))")
                        .foregroundColor(color.opacity(0.7))
                        .font(.caption)
                }
            } else {
                // Just show original amount
                Text("\(symbol)\(String(format: "%.2f", amount))")
                    .foregroundColor(color)
                    .font(font)
            }
        }
    }
}

// MARK: - Empty State Views

struct EmptyStateView: View {
    let systemImage: String
    let title: String
    let message: String
    let buttonText: String
    let action: () -> Void
    
    var body: some View {
        VStack(spacing: 20) {
            Image(systemName: systemImage)
                .font(.system(size: 60))
                .foregroundColor(.secondary)
            
            Text(title)
                .font(.title2)
                .fontWeight(.semibold)
            
            Text(message)
                .font(.body)
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 32)
            
            Button(action: action) {
                Text(buttonText)
                    .fontWeight(.semibold)
                    .padding(.horizontal, 24)
                    .padding(.vertical, 12)
                    .background(Color.accentColor)
                    .foregroundColor(.white)
                    .cornerRadius(10)
            }
            .padding(.top, 8)
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(UIColor.systemGroupedBackground))
    }
}

// MARK: - Participant Avatar

struct ParticipantAvatar: View {
    let participant: User
    let size: CGFloat

    init(participant: User, size: CGFloat = 40) {
        self.participant = participant
        self.size = size
    }

    var body: some View {
        ZStack {
            Circle()
                .fill(participant.avatarColor.opacity(0.2))
                .frame(width: size, height: size)

            Text(participant.initials)
                .font(.system(size: size * 0.4, weight: .semibold))
                .foregroundColor(participant.avatarColor)
        }
        .overlay(
            Circle()
                .strokeBorder(participant.avatarColor.opacity(0.3), lineWidth: 1)
        )
    }
}

// MARK: - User Avatar Extensions

extension User {
    /// Generates a consistent color for a participant based on their ID
    var avatarColor: Color {
        if !isClaimed {
            return .orange // Unclaimed users get orange color
        }

        // Hash the user ID to generate a consistent color
        let hash = abs(id.hashValue)
        let colors: [Color] = [
            .blue, .green, .purple, .pink,
            .red, .indigo, .teal, .cyan, .mint, .brown
        ]
        return colors[hash % colors.count]
    }

    /// Get initials from participant name
    var initials: String {
        let components = name.components(separatedBy: " ")
        if components.count >= 2 {
            let first = components[0].prefix(1)
            let last = components[1].prefix(1)
            return "\(first)\(last)".uppercased()
        } else {
            return String(name.prefix(2)).uppercased()
        }
    }
}

// MARK: - Participant Avatar Variants

/// A participant avatar with name label below
struct ParticipantAvatarWithName: View {
    let participant: User
    let size: CGFloat

    init(participant: User, size: CGFloat = 50) {
        self.participant = participant
        self.size = size
    }

    var body: some View {
        VStack(spacing: 6) {
            ParticipantAvatar(participant: participant, size: size)

            Text(participant.name)
                .font(.caption)
                .lineLimit(1)
                .frame(width: size + 10)
        }
    }
}

/// Stacked avatars for showing multiple participants
struct StackedParticipantAvatars: View {
    let participants: [User]
    let size: CGFloat
    let maxDisplay: Int

    init(participants: [User], size: CGFloat = 32, maxDisplay: Int = 3) {
        self.participants = participants
        self.size = size
        self.maxDisplay = maxDisplay
    }

    var body: some View {
        HStack(spacing: -size * 0.3) {
            ForEach(Array(participants.prefix(maxDisplay).enumerated()), id: \.element.id) { index, participant in
                ParticipantAvatar(participant: participant, size: size)
                    .zIndex(Double(maxDisplay - index))
            }

            if participants.count > maxDisplay {
                Circle()
                    .fill(Color.gray.opacity(0.2))
                    .frame(width: size, height: size)
                    .overlay(
                        Text("+\(participants.count - maxDisplay)")
                            .font(.system(size: size * 0.35, weight: .medium))
                            .foregroundColor(.secondary)
                    )
            }
        }
    }
}

// MARK: - Floating Action Button

struct FloatingActionButton: View {
    let systemImage: String
    let action: () -> Void
    
    var body: some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.system(size: 24, weight: .semibold))
                .foregroundColor(.white)
                .frame(width: 60, height: 60)
                .background(Color.accentColor)
                .cornerRadius(30)
                .shadow(color: Color.black.opacity(0.2), radius: 4, x: 0, y: 2)
        }
    }
}

// MARK: - Badge View

struct BadgeView: View {
    let text: String
    let color: Color
    
    var body: some View {
        Text(text)
            .font(.caption)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(color.opacity(0.2))
            .foregroundColor(color)
            .cornerRadius(4)
    }
}

// MARK: - Section Header

struct SectionHeaderView: View {
    let title: String
    let systemImage: String?
    
    init(title: String, systemImage: String? = nil) {
        self.title = title
        self.systemImage = systemImage
    }
    
    var body: some View {
        HStack(spacing: 8) {
            if let systemImage = systemImage {
                Image(systemName: systemImage)
                    .foregroundColor(.secondary)
            }
            
            Text(title)
                .font(.headline)
                .foregroundColor(.secondary)
        }
        .padding(.vertical, 4)
    }
}

// MARK: - Expense Card

struct ExpenseCardView: View {
    let expense: Expense
    let participants: [User]
    let onTap: () -> Void
    let trip: Trip
    
    private var payer: User? {
        participants.first { $0.id == expense.paidBy.id }
    }
    
    var body: some View {
        Button(action: onTap) {
            VStack(alignment: languageAwareHorizontalAlignment, spacing: 12) {
                HStack {
                    VStack(alignment: languageAwareHorizontalAlignment, spacing: 4) {
                        Text(expense.title)
                            .font(.headline)
                            .foregroundColor(.primary)
                            .rtlAwareAlignment()
                        
                        if let payer = payer {
                            Text("\("paid_by".localized) \(payer.name)")
                                .font(.subheadline)
                                .foregroundColor(.secondary)
                                .rtlAwareAlignment()
                        }
                    }
                    
                    Spacer()
                    
                    CurrencyText(
                        amount: expense.amount,
                        symbol: expense.currencySymbol,
                        font: .headline,
                        showBaseConversion: true,
                        expenseCurrency: expense.currencyCode ?? trip.baseCurrencyCode,
                        baseCurrency: trip.baseCurrencyCode,
                        baseSymbol: trip.baseCurrencySymbol,
                        savedConvertedAmount: expense.convertedAmount
                    )
                }
                
                HStack {
                    Text(formatDate(expense.date))
                        .font(.caption)
                        .foregroundColor(.secondary)
                    
                    Spacer()
                    
                    Text("\(expense.shares.count) \("participants".localized)")
                        .font(.caption)
                        .foregroundColor(.secondary)
                }
            }
            .padding()
            .background(Color(UIColor.secondarySystemGroupedBackground))
            .cornerRadius(12)
            .contentShape(Rectangle())
        }
        .buttonStyle(PlainButtonStyle())
    }
    
    private func formatDate(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.dateStyle = .medium
        formatter.timeStyle = .none
        return formatter.string(from: date)
    }
}

// MARK: - Helpers

enum ExpenseSplitType {
    case equal
    case custom
}

// Format currency with the given symbol
func formatCurrency(_ amount: Double, symbol: String = "$") -> String {
    let formatter = NumberFormatter()
    formatter.numberStyle = .currency
    formatter.currencySymbol = symbol
    return formatter.string(from: NSNumber(value: amount)) ?? "\(symbol)\(String(format: "%.2f", amount))"
} 