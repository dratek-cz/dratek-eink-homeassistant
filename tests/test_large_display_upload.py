"""Regression coverage for reliable manual uploads to large displays."""

from __future__ import annotations

import ast
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))

from websocket_sources import find_top_level_function, websocket_source


ROOT = Path(__file__).resolve().parents[1]
COMPONENT = ROOT / "custom_components" / "dratek_eink"
FRONTEND = COMPONENT / "frontend" / "panel" / "panel-devices.mixin.js"
GATEWAY_BACKEND = COMPONENT / "gateway.py"
GATEWAY_FIRMWARE = ROOT / "firmware" / "dratek-eink-gateway" / "src" / "main.cpp"


class LargeDisplayUploadTests(unittest.TestCase):
    def test_gateway_receives_exact_payload_size_before_multipart_body(self) -> None:
        backend = GATEWAY_BACKEND.read_text(encoding="utf-8")
        firmware = GATEWAY_FIRMWARE.read_text(encoding="utf-8")

        self.assertIn('f"&size={len(payload)}"', backend)
        self.assertIn('uploadExpectedSize = (size_t)server.arg("size").toInt();', firmware)
        self.assertIn("uploadPayload.reserve(uploadExpectedSize);", firmware)
        self.assertIn("nextSize > uploadExpectedSize", firmware)
        self.assertIn("receivedSize != uploadExpectedSize", firmware)
        self.assertIn("flashWriteOffset + flashStage.size()", firmware)

    def test_gateway_firmware_avoids_geometric_growth_for_96k_payload(self) -> None:
        firmware = GATEWAY_FIRMWARE.read_text(encoding="utf-8")
        start = firmware.index("void handleTransferUploadChunk()")
        end = firmware.index("void handleTransferUploadComplete()", start)
        upload_handler = firmware[start:end]

        self.assertLess(
            upload_handler.index("uploadPayload.reserve(uploadExpectedSize);"),
            upload_handler.index("uploadPayload.insert("),
        )
        self.assertIn("heap_caps_get_largest_free_block", upload_handler)

    def test_sdk_type_296_uses_its_real_800x480_buffer(self) -> None:
        tree = ast.parse((COMPONENT / "const.py").read_text(encoding="utf-8"))
        device_sizes = next(
            node.value
            for node in tree.body
            if isinstance(node, ast.Assign)
            and any(
                isinstance(target, ast.Name) and target.id == "DEVICE_SIZES"
                for target in node.targets
            )
        )
        sizes = ast.literal_eval(device_sizes)

        self.assertEqual((800, 480), sizes[296])

    def test_template_upload_uses_the_selected_gateway(self) -> None:
        source = FRONTEND.read_text(encoding="utf-8")
        start = source.index("  async _sendDisplayTemplatePreview()")
        end = source.index("  _rememberSentDisplayPreview(", start)
        upload = source[start:end]

        self.assertIn('const gatewayId = String(this._selectedGatewayId || "");', upload)
        self.assertIn('type: "dratek_eink/gateways/send_design"', upload)
        self.assertIn("await this._sendLocalDisplayDesignChunked(payload)", upload)
        self.assertIn("software_version: Number(device.sw || 0)", upload)

    def test_local_design_image_is_split_into_bounded_websocket_messages(self) -> None:
        source = FRONTEND.read_text(encoding="utf-8")
        self.assertIn("const chunkSize = 64 * 1024", source)
        self.assertIn('type: "dratek_eink/upload_design_chunk"', source)
        self.assertIn('type: "dratek_eink/commit_design_upload"', source)

        # The backend side is spread across the ws_*.py modules now, so read the
        # websocket layer as a whole instead of pinning a single file.
        backend = websocket_source()
        self.assertIn("DESIGN_UPLOAD_CHUNK_BYTES = 64 * 1024", backend)
        self.assertIn("websocket_upload_design_chunk", backend)
        self.assertIn("websocket_commit_design_upload", backend)
        self.assertIn("async_decode_design_image(hass, image_data, validate=True)", backend)
        design_image = (COMPONENT / "design_image.py").read_text(encoding="utf-8")
        self.assertIn("b64decode(", design_image)

    def test_manual_design_endpoints_return_after_the_job_is_queued(self) -> None:
        # The handlers live in separate ws_*.py modules; look them up by name so
        # this stays a check on behaviour rather than on which file they sit in.
        handlers = {
            name: find_top_level_function(name)
            for name in ("websocket_send_design", "websocket_send_gateway_design")
        }
        for name, handler in handlers.items():
            submit_calls = [
                node
                for node in ast.walk(handler)
                if isinstance(node, ast.Call)
                and (
                    isinstance(node.func, ast.Attribute)
                    and node.func.attr in {"async_submit", "async_submit_gateway_routes"}
                )
            ]
            self.assertGreaterEqual(len(submit_calls), 1, name)
            for submit_call in submit_calls:
                wait_keywords = [
                    keyword
                    for keyword in submit_call.keywords
                    if keyword.arg == "wait_for_completion"
                ]
                self.assertEqual(1, len(wait_keywords), name)
                self.assertIsInstance(wait_keywords[0].value, ast.Constant)
                self.assertIs(wait_keywords[0].value.value, False)

    def test_chunked_commit_can_wait_for_the_real_transfer_result(self) -> None:
        backend = (COMPONENT / "ws_sending.py").read_text(encoding="utf-8")
        handler_start = backend.index("async def websocket_commit_design_upload(")
        handler = backend[handler_start:]

        self.assertIn('vol.Optional("wait_for_completion", default=False): bool', backend)
        self.assertIn(
            'wait_for_completion=bool(msg.get("wait_for_completion", False))',
            handler,
        )
        frontend = FRONTEND.read_text(encoding="utf-8")
        self.assertIn(
            "wait_for_completion: payload.wait_for_completion === true",
            frontend,
        )


if __name__ == "__main__":
    unittest.main()
