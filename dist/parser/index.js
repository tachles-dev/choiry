"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.toIR = exports.prismaAdapter = void 0;
var prisma_1 = require("./adapters/prisma");
Object.defineProperty(exports, "prismaAdapter", { enumerable: true, get: function () { return prisma_1.prismaAdapter; } });
var toIr_1 = require("./toIr");
Object.defineProperty(exports, "toIR", { enumerable: true, get: function () { return toIr_1.toIR; } });
__exportStar(require("./merge"), exports);
//# sourceMappingURL=index.js.map