for (const trigger of document.querySelectorAll('.classroom-footer [data-policy]')) {
    const dialog = document.getElementById(trigger.dataset.policy);
    trigger.addEventListener('click', () => {
        dialog.showModal();
        dialog.querySelector('.policy-content').scrollTop = 0;
    });
    dialog.addEventListener('close', () => {
        dialog.querySelector('details').open = false;
        trigger.focus({ preventScroll: true });
    });
}
