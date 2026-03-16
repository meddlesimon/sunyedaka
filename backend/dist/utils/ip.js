"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isIpInRange = isIpInRange;
exports.isIpInRanges = isIpInRanges;
/**
 * 判断 IP 是否在 CIDR 段内
 * 支持格式: "192.168.1.0/24" 或单个 IP "192.168.1.100"
 */
function isIpInRange(ip, range) {
    if (!range.includes('/')) {
        return ip === range;
    }
    const [rangeIp, prefixStr] = range.split('/');
    const prefix = parseInt(prefixStr, 10);
    if (isNaN(prefix))
        return false;
    const ipNum = ipToNum(ip);
    const rangeNum = ipToNum(rangeIp);
    if (ipNum === null || rangeNum === null)
        return false;
    const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
    return (ipNum & mask) === (rangeNum & mask);
}
function isIpInRanges(ip, ranges) {
    return ranges.some((r) => isIpInRange(ip, r));
}
function ipToNum(ip) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => isNaN(p) || p < 0 || p > 255))
        return null;
    return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}
