bits 32
org 0x1000
dd entry, release_priority, low_handler, high_handler, finished
entry:
    call release_priority
    mov dword [0x9010], 0x12345678
.wait:
    cmp dword [0x9000], 1
    je .done
    hlt
    jmp .wait
.done:
    cli
    hlt
finished:
    jmp finished

release_priority:
%if CASE == 6
    cli
    sti
    mov dword [0xfee000b0], 0 ; No eligible IRQ: the shadow still consumes the MMIO flag.
    call cross_page_target ; A stale flag must not rewrite this call target.
    mov dword [0xfee00080], 0
%elif CASE == 1
    mov dword [0xfee00080], 0 ; TPR admits the pending interrupt.
    mov eax, [0xfee00080]
%elif CASE == 5
    mov dword [0xfee00080], 0 ; Release a pending APC-class self IPI.
    cmp dword [0x9000], 1
    je .delivered
    mov dword [0x9018], 1 ; Interrupt arrived after the next instruction.
.delivered:
    mov eax, [0xfee00080]
%elif CASE == 2
    mov dword [0xfec00010], 0x8051 ; Unmask the asserted IOAPIC level.
    mov eax, [0xfec00010]
%else
    mov dword [0xfee000b0], 0 ; EOI admits the lower-priority interrupt.
    mov eax, [0xfee00080]
%endif
    ret

low_handler:
    pushad
%if CASE == 2
    mov dx, 0x2000
    xor al, al
    out dx, al ; Acknowledge the fixture device before APIC EOI.
%endif
    mov eax, [esp + 32]
    mov [0x9004], eax
    inc dword [0x9000]
    mov dword [0xfee000b0], 0
    popad
    iretd

high_handler:
    pushad
    sti
    nop
    call release_priority
    inc dword [0x9014]
    popad
    iretd

%if CASE == 6
    times 0x1000 - ($ - $$) db 0x90
cross_page_target:
    mov dword [0x9018], 0x61626364
    ret
%endif
