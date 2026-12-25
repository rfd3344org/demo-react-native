import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Colors } from '../theme/colors';

type BannerTone = 'info' | 'success' | 'warning' | 'error';

const TONE_STYLES: Record<
  BannerTone,
  { bg: string; border: string; text: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  info: {
    bg: Colors.primarySoft,
    border: '#54AEFF',
    text: Colors.primary,
    icon: 'information-circle',
  },
  success: {
    bg: Colors.successSoft,
    border: '#4AC26B',
    text: Colors.success,
    icon: 'checkmark-circle',
  },
  warning: {
    bg: Colors.warningSoft,
    border: '#D4A72C',
    text: Colors.warning,
    icon: 'warning',
  },
  error: {
    bg: Colors.dangerSoft,
    border: '#FF8182',
    text: Colors.danger,
    icon: 'alert-circle',
  },
};

export const StatusBanner: React.FC<{
  tone: BannerTone;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ tone, message, actionLabel, onAction }) => {
  const palette = TONE_STYLES[tone];
  return (
    <View style={[styles.container, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <Ionicons name={palette.icon} size={18} color={palette.text} style={styles.icon} />
      <Text style={[styles.message, { color: palette.text }]}>{message}</Text>
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} style={styles.actionBtn}>
          <Text style={[styles.actionText, { color: palette.text }]}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    gap: 8,
  },
  icon: {
    flexShrink: 0,
  },
  message: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 18,
  },
  actionBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.65)',
  },
  actionText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
